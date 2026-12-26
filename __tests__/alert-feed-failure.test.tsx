import { act, fireEvent, render, screen } from '@testing-library/react'
import SevereAlerts from '@/app/severe/severe-alerts'
import WinterWorkspace from '@/components/winter/winter-workspace'
import USAlertsLink from '@/components/wis-badge'

jest.mock('@/components/winter/winter-national-outlook', () => () => null)

const realFetch = global.fetch
beforeEach(() => jest.useFakeTimers())
afterEach(() => { jest.useRealTimers(); global.fetch = realFetch })
it('distinguishes a winter feed outage from a verified empty result on retry', async () => {
  let available = false
  global.fetch = jest.fn(async () => ({ ok: available, status: available ? 200 : 503, json: async () => ({ alerts: [] }) } as Response))
  await act(async () => { render(<WinterWorkspace />) })
  expect(screen.queryByText(/No active winter alerts/)).not.toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent(/unavailable/i)
  available = true
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /retry outlook and alerts/i })) })
  expect(screen.getByText(/No active winter alerts/)).toBeInTheDocument()
  expect(screen.queryByText(/Winter alerts unavailable/)).not.toBeInTheDocument()
})

it.each(['bad', undefined])('does not treat an invalid winter expiry (%s) as an expired warning', async expires => {
  const alert = { id: 'w1', event: 'Blizzard Warning', severity: 'Extreme', areaDesc: 'Test County', expires }
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ alerts: [alert] }) })
  await act(async () => { render(<WinterWorkspace />) })
  expect(screen.queryByText(/No active winter alerts/)).not.toBeInTheDocument()
  expect(screen.getByText(/Winter alerts unavailable/)).toBeInTheDocument()
})

describe.each([WinterWorkspace, SevereAlerts])('alert feed validation in %p', Panel => {
  it.each([
    {},
    { alerts: [{ id: 'test', event: '  ', severity: 'Extreme', areaDesc: 'Test County', expires: '2099-01-01T00:00:00Z' }] },
    { alerts: [{ id: 'test', event: 'Winter Wind Warning', areaDesc: 'Test County', expires: '2099-01-01T00:00:00Z' }] },
  ])('reports malformed data as unavailable for %j', async data => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => data })
    await act(async () => { render(<Panel />) })
    expect(screen.getByRole('status')).toHaveTextContent(/unavailable/i)
  })
})

describe('Severe alert refresh', () => {
  it('keeps an existing list visible during a background refresh', async () => {
    let finish!: (response: unknown) => void
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ alerts: [{ id: 'test', event: 'Tornado Warning', severity: 'Severe', areaDesc: 'Test County' }] }) })
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    await act(async () => { render(<SevereAlerts />) })
    await act(async () => { jest.advanceTimersByTime(300000) })
    expect(screen.getByText('Tornado Warning')).toBeInTheDocument()
    expect(screen.queryByText('SCANNING FOR SEVERE WEATHER...')).not.toBeInTheDocument()
    await act(async () => finish({ ok: true, json: async () => ({ alerts: [] }) }))
    expect(screen.getByText('NO MATCHING NWS ALERTS')).toBeInTheDocument()
  })
})
it('shows unavailable instead of all clear after a failed severe feed', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false })
  await act(async () => { render(<SevereAlerts />) })
  expect(screen.queryByText('ALL CLEAR')).not.toBeInTheDocument()
  expect(screen.getByText(/Alert status unavailable/)).toBeInTheDocument()
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ alerts: [] }) })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry severe alerts' })) })
  expect(screen.getByText('NO MATCHING NWS ALERTS')).toBeInTheDocument()
})
it('keeps US alerts available without requesting or exposing a stale intensity score', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false })
  await act(async () => { render(<USAlertsLink />) })
  await act(async () => { jest.advanceTimersByTime(300000) })
  expect(screen.getByRole('link', { name: 'US alerts' })).toHaveAttribute('href', '/warnings#us-activity')
  expect(global.fetch).not.toHaveBeenCalled()
})
