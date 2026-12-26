import { render, screen } from '@testing-library/react'
import { AlertTiming, sourceTime } from '@/components/warnings/alert-timing'
import { mapNwsFeatureToDetail } from '@/lib/services/nws-alerts-service'
import sample from '../planning/research/warning-center/wis-snapshot-2026-12-26.json'

const alert = {
  ...mapNwsFeatureToDetail(sample.replaySubset.features[0]),
  onset: '2026-12-26T00:00:00-08:00',
  ends: '2026-12-26T12:30:00-08:00',
  expires: '2026-12-26T04:00:00-08:00',
  effective: '2026-12-25T21:15:00-08:00',
}

it('keeps the issuing offset and distinguishes message expiry from the hazard window', () => {
  render(<AlertTiming alert={alert} />)
  expect(screen.getByText(/Expected onset/)).toHaveTextContent('Dec 26, 12:00 am UTC-08:00')
  expect(screen.getByText(/Expected end/)).toHaveTextContent('Dec 26, 12:30 pm UTC-08:00')
  expect(screen.getByText(/Message expires/)).toHaveTextContent('Dec 26, 4:00 am UTC-08:00')
  expect(screen.getByText(/Effective/)).toHaveTextContent('Dec 25, 9:15 pm UTC-08:00')
  expect(screen.getByText(/Issued/)).toBeVisible()
  expect(sourceTime('2026-12-26T12:00:00+05:30')).toBe('Dec 26, 12:00 pm UTC+05:30')
})

it('omits unavailable times and keeps compact results focused on the hazard window and expiry', () => {
  const view = render(<AlertTiming alert={alert} compact />)
  expect(screen.queryByText(/Effective|Issued/)).toBeNull()
  expect(view.container.querySelectorAll('time')).toHaveLength(3)
  view.rerender(<AlertTiming alert={{ ...alert, onset: undefined, ends: '', effective: alert.sent }} />)
  expect(screen.queryByText(/Expected|Effective/)).toBeNull()
  expect(screen.getByText(/Message expires/)).toBeVisible()
  expect(sourceTime('invalid')).toBe('')
})
