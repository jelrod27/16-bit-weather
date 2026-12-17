import { readObservationLayers } from '@/lib/radar/nowcoast'
import { observationAt, observationRegion } from '@/lib/radar/observation-time'
import { readRainfallOutlook, rainfallAtPoint } from '@/lib/radar/rainfall-outlook'
import capture from '../scripts/fixtures/mrms-2026-12-15.json'
import { cadenceSeconds, distribution, matchFrames, publicationBounds } from '../scripts/mrms-samples'

it('replays the matched capture and leaves a missing observation unpaired', () => {
  const frames = capture.pairs.map(({ time, path }) => ({ time: time / 1000, path }))
  expect(matchFrames(frames, capture.times)).toEqual(capture.pairs)
  const missing = capture.times.filter(t => t !== capture.pairs[1].mrms)
  expect(matchFrames(frames, missing)[1]).toMatchObject({ mrms: null, offsetSeconds: null })
  expect(cadenceSeconds(capture.times)).toEqual({ n: 100, median: 240, p95: 259 })
  expect(cadenceSeconds(capture.rv)).toEqual({ n: 12, median: 600, p95: 600 })
  const first = capture.samples.filter(s => s.provider === 'mrms' && s.pass === 'first')
  expect(distribution(first.map(s => s.elapsed))).toEqual({ n: 9, median: 45, p95: 89 })
  expect(distribution([])).toEqual({ n: 0, median: null, p95: null })
})

it('bounds first availability only when a new scan appears between polls', () => {
  const started = Date.parse('2026-12-15T15:45:13Z')
  const previous = { started, completed: started + 5000, latest: Date.parse('2026-12-15T15:35:46Z') }
  const latest = Date.parse('2026-12-15T15:39:54Z')
  const next = { started: started + 25000, completed: started + 30000, latest }
  expect(publicationBounds(previous, { ...next, latest: previous.latest })).toBeNull()
  // A scan could have appeared while the slower request was still in flight.
  expect(publicationBounds(previous, next)).toEqual({ latest, minMs: 319000, maxMs: 349000 })
})

const first = Date.parse('2026-12-14T18:00Z')
const minute = 60000
const times = '2026-12-14T18:00Z/2026-12-14T18:10Z/PT5M,2026-12-14T18:05Z'
const xml = (name: string) => `<WMS_Capabilities><Capability><Layer>
  <Layer><Name>${name}</Name><Title>Observation</Title><Dimension name="time">${times}</Dimension></Layer>
  <Layer><Name>other</Name><Title>Unsupported</Title></Layer>
</Layer></Capability></WMS_Capabilities>`

it.each([
  ['satellite', 'goes_longwave_imagery'],
  ['lightning', 'ldn_lightning_strike_density'],
  ['radar', 'conus_base_reflectivity_mosaic'],
] as const)('selects the advertised %s product and deduplicates observation times', (kind, name) => {
  const catalog = readObservationLayers(xml(name), kind)
  expect(catalog).toEqual([{ name, title: 'Observation', times: [first, first + 5 * minute, first + 10 * minute] }])
  expect(readObservationLayers(xml('wrong_name'), kind)).toEqual([])
})

it('never borrows observations from later frames or across an outage', () => {
  expect(observationAt([first + minute, first], first + 500, 10)).toBe(first)
  expect(observationAt([first], first - 1, 10)).toBeNull()
  expect(observationAt([first], first + 15 * minute, 15)).toBe(first)
  expect(observationAt([first], first + 15 * minute + 1, 15)).toBeNull()
  expect(observationAt([], first, 10)).toBeNull()
  expect(observationRegion(51.5, -0.12)).toBeNull()
  expect(observationRegion(37.7, -121.9)).toBe('west')
})

function outline(dn: number, day = 1) {
  return {
    type: 'Feature',
    properties: { dn, PRODUCT: 'Day ' + day + ' Excessive Rainfall Potential Forecast',
      ISSUE_TIME: '2026-12-14 15:56:00', START_TIME: '2026-12-14 16:00:00', END_TIME: '2026-12-15 12:00:00' },
    geometry: { type: 'Polygon', coordinates: [[[-100, 34], [-95, 34], [-95, 38], [-100, 38], [-100, 34]]] },
  }
}

it.each([1, 2, 3, 4, 5])('uses the highest overlapping WPC category on day %i and respects rollover', day => {
  const data = readRainfallOutlook({ type: 'FeatureCollection', features: [outline(3, day), outline(1, day)] }, day)
  expect(data.day).toBe(day)
  expect(rainfallAtPoint(data, 36, -97, first)).toContain('Moderate')
  expect(rainfallAtPoint(data, 38, -120, first)).toContain('Outside outlined')
  expect(rainfallAtPoint(data, 55, -3, first)).toContain('Outside WPC')
  expect(rainfallAtPoint(data, 36, -97, data.end)).toContain('expired')
})

it('recognizes only a dated WPC no-area marker and never plots it', () => {
  const marker = {
    type: 'Feature', geometry: { type: 'Point', coordinates: [-98.03, 40.84] },
    properties: { ...outline(0, 4).properties, OUTLOOK: 'None Expected' },
  }
  const product = { type: 'FeatureCollection', features: [marker] }
  const data = readRainfallOutlook(product, 4)
  expect(data.features).toEqual([])
  expect(rainfallAtPoint(data, 36, -97, first)).toContain('No excessive rainfall areas outlined')
  expect(rainfallAtPoint(data, 55, -3, first)).toContain('Outside WPC')
  expect(rainfallAtPoint(data, 36, -97, data.end)).toContain('expired')
  expect(() => readRainfallOutlook(product, 3)).toThrow()
  for (const features of [[marker, outline(1, 4)], [marker, marker],
    [{ ...marker, properties: { ...marker.properties, OUTLOOK: 'Unknown' } }],
    [{ ...marker, properties: { ...marker.properties, ISSUE_TIME: '' } }]]) {
    expect(() => readRainfallOutlook({ ...product, features }, 4)).toThrow()
  }
})

it('rejects undated, incomplete, unknown and mixed-period products', () => {
  const item = outline(2)
  item.properties.END_TIME = '2026-12-16 12:00:00'
  for (const features of [[], [outline(0)], [outline(1), item], [{}]]) {
    expect(() => readRainfallOutlook({ type: 'FeatureCollection', features }, 1)).toThrow()
  }
})
