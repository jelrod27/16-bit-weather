/** @jest-environment node */
import { mayShowSchedule, mayShowFiling, publicAircraft, withheld } from '@/lib/aviation/aircraft-privacy'
import type { Aircraft } from '@/lib/aviation/aircraft-types'

const original = process.env.FREEFLIGHTMAP_API_KEY
const traffic = [
  { callsign: 'TST10', registration: 'N101' },
  { callsign: 'TST20', registration: 'N102' },
  { callsign: 'TST30', registration: null },
] as Aircraft[]

afterEach(() => {
  jest.restoreAllMocks()
  if (original == null) delete process.env.FREEFLIGHTMAP_API_KEY
  else process.env.FREEFLIGHTMAP_API_KEY = original
})

it('keeps standalone ADS-B independent of the filter when FreeFlightMap is disabled', async () => {
  delete process.env.FREEFLIGHTMAP_API_KEY
  const upstream = jest.spyOn(global, 'fetch')
  expect(await publicAircraft(traffic)).toEqual(traffic)
  expect(upstream).not.toHaveBeenCalled()
})

it('compares normalized callsigns, registrations and padded identifiers', () => {
  const names = new Set(['N101', 'TST20', 'GTST'])
  expect(withheld(names, 'LN101', 'OTHER')).toBe(true)
  expect(withheld(names, 'TST0020', 'OTHER')).toBe(true)
  expect(withheld(names, 'ABC', 'G-TST')).toBe(true)
  expect(withheld(names, 'TST10', 'N102')).toBe(false)
})

function metadata(date: number): Response {
  return Response.json([{ sha: 'a'.repeat(40), commit: { author: { date: new Date(date).toISOString() } } }])
}

it('refuses stale and truncated lists and checks filings and traffic against the same revision', async () => {
  process.env.FREEFLIGHTMAP_API_KEY = 'test-key'
  const upstream = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(metadata(Date.now() - 11 * 86400_000))
    .mockResolvedValueOnce(metadata(Date.now()))
    .mockResolvedValueOnce(new Response('N101'))
    .mockResolvedValueOnce(metadata(Date.now()))
    .mockResolvedValueOnce(new Response('N101\n' + Array.from({ length: 70000 }, (_, i) => 'TEST' + i).join('\n')))
  await expect(publicAircraft(traffic)).rejects.toThrow(/out of date/)
  await expect(publicAircraft(traffic)).rejects.toThrow(/Incomplete/)
  expect(await publicAircraft(traffic)).toEqual([traffic[1]])
  expect(await mayShowFiling('TST10', 'N101')).toBe(false)
  expect(await mayShowFiling('TST20', 'N102')).toBe(true)
  expect(await mayShowSchedule('LN101')).toBe(false)
  expect(await mayShowSchedule('TST20')).toBe(true)
  expect(upstream).toHaveBeenCalledTimes(5)
})
