import { nationalCategory } from '@/hooks/use-spc-outlook'
import { categoricalForecast } from '@/lib/services/spc-categorical'

const now = Date.parse('2026-12-26T20:05Z')
const geometry = { type: 'Polygon', coordinates: [[[-98, 31], [-92, 32], [-93, 37], [-98, 31]]] }
const feature = (LABEL: string, props = {}, shape = geometry) => ({
  type: 'Feature', properties: { LABEL, ISSUE: '202612261945', VALID: '202612262000', EXPIRE: '202612271200', ...props },
  geometry: shape,
})
const collection = (...features: unknown[]) => ({ type: 'FeatureCollection', features }) as never

it('ranks official categories and never invents a quiet day for missing data', () => {
  expect(nationalCategory(collection(feature('MRGL'), feature('ENH'), feature('SLGT')))).toBe('Enhanced')
  expect(nationalCategory(collection(feature('TSTM')))).toBe('General Thunderstorms')
  expect(nationalCategory(collection(feature('TSTM'), feature('UNKNOWN')))).toBeNull()
  expect(nationalCategory(collection())).toBeNull()
  expect(nationalCategory({} as never)).toBeNull()
  expect(nationalCategory({ features: [], noRiskLabel: 'No Thunderstorms Forecast' } as never)).toBe('No Thunderstorms Forecast')
})

it('accepts UTC compact and ISO times and checks each feature for consistency', () => {
  const iso = feature('HIGH', { ISSUE_ISO: '2026-12-26T14:45:00-05:00' })
  expect(categoricalForecast(collection(iso), 1, now)?.issued).toBe('2026-12-26T19:45:00.000Z')
  for (const bad of [
    feature('UNKNOWN'), feature('HIGH', { ISSUE_ISO: '2026-12-26T19:46:00Z' }),
    feature('HIGH', { ISSUE: '202612262006' }), feature('HIGH', { VALID: '' }),
    feature('HIGH', { ISSUE: '202602300200' }), feature('HIGH', { VALID: '202612271201' }),
    feature('HIGH', { EXPIRE: '202612261200' }), feature('HIGH', { EXPIRE: '202612301200' }),
    feature('HIGH', {}, { type: 'Polygon', coordinates: [] }),
    feature('HIGH', {}, { type: 'Polygon', coordinates: [[[1, 1], [2, 3], [4, 5], [6, 7]]] }),
    feature('HIGH', {}, { type: 'GeometryCollection', coordinates: [] }), null,
  ]) {
    expect(categoricalForecast(collection(bad), 1, now)).toBeNull()
  }
  expect(categoricalForecast(collection(iso, feature('MRGL', { ISSUE: '202612261944' })), 1, now)).toBeNull()
})

it('respects 12Z forecast boundaries even before a future period begins', () => {
  const day2 = collection(feature('SLGT', { VALID: '202612271200', EXPIRE: '202612281200' }))
  const day3 = collection(feature('MDT', { VALID: '202612281200', EXPIRE: '202612291200' }))
  expect(categoricalForecast(day2, 2, now)?.day).toBe(2)
  expect(categoricalForecast(day3, 3, now)?.day).toBe(3)
  expect(categoricalForecast(day2, 1, now)).toBeNull()
  expect(categoricalForecast(day3, 2, now)).toBeNull()
  expect(categoricalForecast(day2, 3, now)).toBeNull()
  expect(categoricalForecast(day2, 2, Date.parse('2026-12-27T12:00Z'))).toBeNull()
  expect(categoricalForecast(day3, 3, Date.parse('2026-12-27T12:00Z'))).toBeNull()
})
