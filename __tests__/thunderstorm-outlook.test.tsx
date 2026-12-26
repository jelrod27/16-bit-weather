import { act, fireEvent, render, screen, within } from '@testing-library/react'
import SPCDay1RiskStrip from '@/components/warnings/spc-day1-strip'
import ThunderstormOutlook from '@/components/warnings/thunderstorm-outlook'

const original = global.fetch
const pin = { label: 'New York', lat: 40.7, lon: -74, country: 'US', timezone: 'America/New_York' }
const issued = '2027-03-13T05:50:00Z'
const valid = '2027-03-13T12:00:00Z'
const expires = '2027-03-14T12:00:00Z'
const polygon = {
  properties: { LABEL: 'HIGH' },
  geometry: { type: 'Polygon', coordinates: [[[-98, 30], [-93, 30], [-93, 35], [-98, 35], [-98, 30]]] },
}
const data = {
  forecast: { version: 1, day: 1, complete: true, scope: 'CONUS', provider: 'SPC', issued, valid, expires, displayUntil: expires },
  features: [polygon],
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2027-03-13T06:15:00Z'))
  global.fetch = jest.fn(async (input: RequestInfo | URL) => ({
    ok: String(input).includes('day=1'), json: async () => data,
  } as Response))
})
afterEach(() => {
  global.fetch = original
  jest.useRealTimers()
})

it('loads only on demand, changes scope without refetching and formats both DST offsets at the pin', async () => {
  const { rerender } = render(<ThunderstormOutlook pin={pin} coverage="supported" />, { reactStrictMode: true })
  expect(global.fetch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /Thunderstorm outlook/ }))
  const day = within(screen.getByRole('region', { name: 'Day 1' }))
  expect(await day.findByText('High')).toBeVisible()
  expect(day.getByText('No outlined risk at this pin')).toBeVisible()
  expect(day.getByText(/Mar 13, 7:00 AM EST/)).toBeVisible()
  expect(day.getByText(/Mar 14, 8:00 AM EDT/)).toBeVisible()
  expect(day.getByText(/Mar 13, 12:50 AM EST/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Retry Day 2' })).toBeVisible()
  rerender(<ThunderstormOutlook pin={{ ...pin, label: 'Toronto', country: 'CA', lat: 43.65, lon: -79.38 }} coverage="supported" />)
  expect(day.getByText('Outside SPC coverage')).toBeVisible()
  expect(day.queryByText(/No outlined/)).toBeNull()
  rerender(<ThunderstormOutlook pin={{ label: 'Coordinates', lat: 32, lon: -97 }} coverage="unavailable" />)
  expect(day.getByText('Coverage unverified')).toBeVisible()
  rerender(<ThunderstormOutlook pin={{ label: 'Coordinates', lat: 32, lon: -97 }} coverage="supported" />)
  expect(day.getAllByText('High')).toHaveLength(2)
  expect(global.fetch).toHaveBeenCalledTimes(3)
  for (const [url] of (global.fetch as jest.Mock).mock.calls) expect(url).not.toContain('point=')
})

it('drops an expired forecast immediately even when the next fetch stalls', async () => {
  jest.setSystemTime(Date.parse(expires) - 5000)
  render(<ThunderstormOutlook pin={null} coverage="loading" />)
  fireEvent.click(screen.getByRole('button', { name: /Thunderstorm outlook/ }))
  expect(await screen.findByText('High')).toBeVisible()
  expect(screen.queryByText('At your pin')).toBeNull()
  global.fetch = jest.fn(() => new Promise<Response>(() => {}))
  act(() => { jest.advanceTimersByTime(5000) })
  expect(screen.queryByText('High')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Day 1 map' })).toBeNull()
})

it('retains the single-day rollout fallback without inheriting a distant national high', async () => {
  render(<SPCDay1RiskStrip pin={pin} coverage="supported" />)
  expect(await screen.findByText('No outlined risk at this pin')).toBeVisible()
  expect(screen.queryByText('High')).toBeNull()
  expect(global.fetch).toHaveBeenCalledTimes(1)
})
