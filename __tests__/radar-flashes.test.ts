/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/radar/flashes/route'
import { decodeGlm, glmInterval, glmReport } from '@/lib/radar/glm'
import { flashBand, flashBounds, flashMessage, visibleFlashes } from '@/lib/radar/flashes'

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: async () => ({ allowed: true, headers: {} }),
}))

const mockDataset = jest.fn()
jest.mock('jsfive', () => ({ File: class { get = mockDataset } }))

const end = Date.parse('2026-12-15T15:50:00Z')
const start = end - 300000
const stamp = (t: number) => '202634915' + new Date(t).toISOString().slice(14, 19).replace(':', '') + '0'
const keys = Array.from({ length: 15 }, (_, i) => {
  const time = start + i * 20000
  return 'GLM-L2-LCFA/2026/349/15/OR_GLM-L2-LCFA_G19_s' + stamp(time) + '_e' + stamp(time + 20000) + '_c20263491550020.nc'
})

beforeEach(() => { jest.spyOn(Date, 'now').mockReturnValue(end + 30000) })
afterEach(() => { jest.restoreAllMocks() })

it('uses the playback clock and excludes future detections and the old boundary', () => {
  expect([-1, 0, 59999, 60000, 179999, 180000, 299999, 300000].map(age => flashBand(end - age, end)))
    .toEqual([null, 0, 0, 1, 1, 2, 2, null])
  expect(visibleFlashes([[end, -81, 28], [end + 1, -81, 28], [end, -122, 37]], end, [-82, 27, -80, 29]))
    .toEqual([[end, -81, 28]])
  expect(flashBounds([-180, -80, 180, 80])).toEqual([-125, 24, -66, 50])
  expect(flashBounds([-1, 51, 1, 52])).toBeNull()
})

it('requires the entire interval and chooses only the latest copy of a scan', () => {
  const replacement = keys[0].replace('50020.nc', '50023.nc')
  const complete = glmInterval(end, [replacement, ...keys, keys[4]])
  expect(complete.status).toBe('complete')
  expect(complete.slots).toHaveLength(15)
  expect(complete.slots[0].key).toBe(replacement)
  expect(glmInterval(end, keys.slice(1)).status).toBe('missing')
  expect(glmInterval(end, keys.slice(0, -1)).status).toBe('delayed')
  expect(glmInterval(end, keys.slice(0, -6)).status).toBe('stale')
  expect(glmInterval(end, []).status).toBe('missing')
  expect(glmInterval(end, keys.map(k => k.replace('G19', 'G18'))).slots).toHaveLength(0)
})

it('only describes an empty result when the entire interval was observed', () => {
  const empty = { through: end, flashes: [] }
  expect(flashMessage({ ...empty, status: 'complete' })).toContain('No flashes detected')
  for (const status of ['partial', 'missing', 'delayed', 'stale'] as const) {
    expect(flashMessage({ ...empty, status })).not.toContain('No flashes')
  }
})

function fakeScan(time: number) {
  const fields: Record<string, number[]> = {
    flash_count: [4], percent_uncorrectable_L0_errors: [0],
    flash_id: [1, 1, 2, 3], flash_quality_flag: [0, 0, 1, 0],
    flash_lat: [28, 28, 28, 37], flash_lon: [-81, -81, -81, -122],
    flash_time_offset_of_last_event: [-25536, -25536, 15000, 20000],
  }
  mockDataset.mockImplementation((name: string) => ({
    value: fields[name],
    attrs: { units: 'seconds since ' + new Date(time).toISOString().replace('T', ' ').slice(0, -1),
      scale_factor: [0.0004], add_offset: [-5], _Unsigned: 'true' },
  }))
  return fields
}

it('decodes signed storage as unsigned offsets and ignores duplicates and low quality flashes', () => {
  const fields = fakeScan(start)
  const bytes = new ArrayBuffer(1)
  expect(decodeGlm(bytes, start)).toEqual([[start + 11000, -81, 28], [start + 3000, -122, 37]])
  expect(() => decodeGlm(bytes, start + 20000)).toThrow('time encoding')
  fields.flash_quality_flag.fill(1)
  expect(decodeGlm(bytes, start)).toBeNull()
  fields.flash_lat.pop()
  expect(() => decodeGlm(bytes, start)).toThrow('Incomplete')
})

function request(time: number, bbox = '-82,27,-80,29') {
  return GET(new NextRequest('http://localhost/api/radar/flashes?end=' + time + '&bbox=' + bbox))
}

it('rejects invalid, unaligned, out-of-bounds and future requests before contacting NOAA', async () => {
  const network = jest.spyOn(global, 'fetch')
  for (const value of [start - 10800000, end + 300000, end - 1, NaN]) expect((await request(value)).status).toBe(400)
  for (const bounds of ['1,2,3,4', '-89,,0,45', 'nonsense', '-80,27,-82,29']) expect((await request(end, bounds)).status).toBe(400)
  expect(network).not.toHaveBeenCalled()
})

it('retries failed downloads and retains good scans when one scan is degraded across viewports', async () => {
  const network = jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(null, { status: 503 }))
  await expect(glmReport(end, new AbortController().signal)).rejects.toThrow('download failed')
  const xml = '<ListBucketResult>' + keys.map(k => '<Contents><Key>' + k + '</Key></Contents>').join('') + '</ListBucketResult>'
  network.mockResolvedValueOnce(new Response(xml))
  const aborted = AbortSignal.abort()
  await expect(glmReport(end, aborted)).rejects.toThrow()
  network.mockImplementation(async () => new Response('mock scan'))
  let index = 0
  const getTime = () => start + index++ * 20000
  fakeScan(start)
  const read = mockDataset.getMockImplementation()!
  mockDataset.mockImplementation((name: string) => {
    const dataset = read(name)
    if (name === 'flash_quality_flag' && index === 1) return { ...dataset, value: [1, 1, 1, 1] }
    if (name === 'flash_time_offset_of_last_event') dataset.attrs.units = 'seconds since ' + new Date(getTime()).toISOString().replace('T', ' ').slice(0, -1)
    return dataset
  })
  const response = await request(end)
  expect(response.status).toBe(200)
  const report = await response.json()
  expect(report.status).toBe('partial')
  expect(report.flashes).toHaveLength(14)
  expect(flashMessage(report)).toContain('14 flashes')
  const other = await (await request(end, '-110,32,-105,35')).json()
  expect(other.flashes).toEqual([])
  expect(flashMessage(other)).toContain('Partial data')
  expect(network).toHaveBeenCalledTimes(17)
})
