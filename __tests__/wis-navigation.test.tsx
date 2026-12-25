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

it('shares one poll, skips hidden tabs, resumes when due and stops on unmount', async () => {
  jest.useFakeTimers()
  const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ score: 25, level: 'yellow', label: 'MODERATE', totalAlerts: 30 }),
  })
  const view = render(<Navigation />)
  await act(async () => { await jest.advanceTimersByTimeAsync(0) })
  expect(screen.getByText('25')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Toggle navigation menu' }))
  expect(screen.getAllByText('25')).toHaveLength(2)
  expect(global.fetch).toHaveBeenCalledTimes(1)

  async function visibility(value: boolean) {
    hidden.mockReturnValue(value)
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  }
  await visibility(true)
  await visibility(false)
  expect(global.fetch).toHaveBeenCalledTimes(1)
  await act(async () => { await jest.advanceTimersByTimeAsync(300000) })
  expect(global.fetch).toHaveBeenCalledTimes(2)
  await visibility(true)
  await act(async () => { await jest.advanceTimersByTimeAsync(600000) })
  expect(global.fetch).toHaveBeenCalledTimes(2)
  await visibility(false)
  expect(global.fetch).toHaveBeenCalledTimes(3)
  view.unmount()
  await visibility(false)
  await jest.advanceTimersByTimeAsync(300000)
  expect(global.fetch).toHaveBeenCalledTimes(3)
})
