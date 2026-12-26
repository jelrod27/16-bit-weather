import { warningFrameMessage } from '@/lib/radar/warning-window'
import { summarizeOutlook } from '@/hooks/use-spc-outlook'

const alert = { effective: '2026-12-13T20:00:00-06:00', ends: '2026-12-13T21:15:00-06:00', expires: '2026-12-14T04:00Z' }
const end = Date.parse(alert.ends)
const now = end - 60_000

it('hides both future and expired warnings and restores valid frames only while live', () => {
  const frames = [end - 1, end, end + 1, end - 1, Date.parse(alert.effective) - 1]
  expect(frames.map(t => !warningFrameMessage(alert, t, now))).toEqual([true, false, false, true, false])
  expect(warningFrameMessage(alert, now, end)).toMatch(/no longer/)
  expect(warningFrameMessage({ ...alert, messageType: 'Cancel' }, now, now)).toMatch(/no longer/)
  expect(warningFrameMessage({}, end, now)).toMatch(/unavailable/)
  expect(warningFrameMessage({ ...alert, ends: '' }, end, now)).toBeNull()
})

it('keeps national, local, no outlined risk, expired and missing responses distinct', () => {
  const area = (west: number, LABEL: string) => ({
    properties: { LABEL }, geometry: { type: 'Polygon', coordinates: [
      [[west, 35], [west + 5, 35], [west + 5, 40], [west, 40], [west, 35]],
    ] },
  })
  const outlook = { features: [area(-100, 'HIGH'), area(-80, 'MRGL')], forecast: {
    version: 1, provider: 'SPC', day: 1, complete: true, scope: 'CONUS',
    issued: alert.effective, valid: alert.effective, expires: alert.expires, displayUntil: alert.expires,
  } }
  const pin = { lon: -78, lat: 37, label: 'Virginia' }
  expect(summarizeOutlook(outlook as never, 1, pin, 'supported', now)).toMatchObject({ national: 'High', local: 'Marginal' })
  expect(summarizeOutlook(outlook as never, 1, null, 'loading', now)?.local).toBeNull()
  expect(summarizeOutlook(outlook as never, 1, { ...pin, lon: -90 }, 'supported', now)?.local).toMatch(/No outlined/)
  expect(summarizeOutlook(outlook as never, 1, pin, 'supported', Date.parse(alert.expires))).toBeNull()
  expect(summarizeOutlook({} as never, 1, pin, 'supported', now)).toBeNull()
})
