import { warningFrameMessage } from '@/lib/radar/warning-window'
import { summarizeOutlook } from '@/hooks/use-spc-day1-summary'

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
  const outlook = { features: [{ properties: { LABEL: 'HIGH' } }], expires: alert.expires,
    pointRisk: { label: 'Marginal', riskCode: 'MRGL', fill: 'green' } }
  expect(summarizeOutlook(outlook as never, true, now).riskCode).toBe('MRGL')
  expect(summarizeOutlook(outlook as never, false, now).riskCode).toBe('HIGH')
  expect(summarizeOutlook({ ...outlook, pointRisk: null } as never, true, now).label).toMatch(/Outside/)
  expect(summarizeOutlook(outlook as never, true, Date.parse(alert.expires)).label).toMatch(/expired/)
  expect(summarizeOutlook({} as never, true, now).label).toMatch(/unavailable/)
})
