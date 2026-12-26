import { act, fireEvent, render, screen } from '@testing-library/react'
import Navigation from '@/components/navigation'

jest.mock('next/navigation', () => ({ usePathname: () => '/' }))
jest.mock('@/components/auth/auth-button', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/alerts/alert-bell', () => ({ __esModule: true, default: () => null }))

const originalFetch = global.fetch
afterEach(() => {
  global.fetch = originalFetch
  jest.restoreAllMocks()
  jest.useRealTimers()
})

it('never polls the retired national badge on mobile, desktop or visibility changes', async () => {
  jest.useFakeTimers()
  const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ score: 25, level: 'yellow', label: 'MODERATE', totalAlerts: 30 }),
  })
  const view = render(<Navigation />)
  await act(async () => { await jest.advanceTimersByTimeAsync(0) })
  expect(screen.queryByText('25')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Toggle navigation menu' }))
  expect(screen.getAllByRole('link', { name: 'US alerts' })).toHaveLength(2)
  expect(global.fetch).not.toHaveBeenCalled()

  async function visibility(value: boolean) {
    hidden.mockReturnValue(value)
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  }
  await visibility(true)
  await visibility(false)
  expect(global.fetch).not.toHaveBeenCalled()
  await act(async () => { await jest.advanceTimersByTimeAsync(300000) })
  expect(global.fetch).not.toHaveBeenCalled()
  await visibility(true)
  await act(async () => { await jest.advanceTimersByTimeAsync(600000) })
  expect(global.fetch).not.toHaveBeenCalled()
  await visibility(false)
  expect(global.fetch).not.toHaveBeenCalled()
  view.unmount()
  await visibility(false)
  await jest.advanceTimersByTimeAsync(300000)
  expect(global.fetch).not.toHaveBeenCalled()
})
