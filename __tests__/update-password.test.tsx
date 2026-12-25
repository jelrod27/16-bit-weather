import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import UpdatePasswordPage from '@/app/auth/update-password/page'

const mockGetSession = jest.fn()
const mockUpdatePassword = jest.fn()
const mockRouter = { push: jest.fn(), refresh: jest.fn() }
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }))
jest.mock('@/lib/supabase/client', () => ({
  supabase: { auth: { getSession: () => mockGetSession() } },
}))
jest.mock('@/lib/supabase/auth', () => ({
  updatePassword: (password: string) => mockUpdatePassword(password),
}))

afterEach(() => {
  jest.useRealTimers()
  jest.clearAllMocks()
  jest.restoreAllMocks()
})

it.each(['pending', 'countdown', 'stay'])('only redirects if still on the password page (%s)', async (phase) => {
  mockGetSession.mockResolvedValueOnce({ data: { session: {} } })
  mockUpdatePassword.mockResolvedValueOnce({ error: null })
  const { unmount } = render(<UpdatePasswordPage />)
  const submit = screen.getByTestId('update-password-submit')
  await waitFor(() => expect(submit).toBeEnabled())
  for (const id of ['update-password-input', 'update-password-confirm-input']) {
    fireEvent.change(screen.getByTestId(id), { target: { value: 'example-input' } })
  }
  jest.useFakeTimers()
  fireEvent.click(submit)
  expect(mockUpdatePassword).toHaveBeenCalledTimes(1)
  if (phase === 'pending') unmount()
  await act(async () => { await mockUpdatePassword.mock.results[0].value })
  if (phase !== 'pending') expect(screen.getByTestId('update-password-success')).toBeVisible()
  if (phase === 'countdown') unmount()
  act(() => jest.advanceTimersByTime(1499))
  expect(mockRouter.push).not.toHaveBeenCalled()
  act(() => jest.advanceTimersByTime(1))
  expect(mockRouter.push).toHaveBeenCalledTimes(phase === 'stay' ? 1 : 0)
  expect(mockRouter.refresh).toHaveBeenCalledTimes(phase === 'stay' ? 1 : 0)
  if (phase === 'stay') expect(mockRouter.push).toHaveBeenCalledWith('/dashboard')
})

it('logs only the failed operation when the recovery session check throws', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  mockGetSession.mockRejectedValueOnce(new Error('private-session-detail'))
  render(<UpdatePasswordPage />)

  expect(await screen.findByText('Request New Link')).toBeInTheDocument()
  expect(log.mock.calls).toEqual([['[update-password] Session check failed']])
})

it('keeps the submitted password and exception out of logs and error messages', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  mockGetSession.mockResolvedValueOnce({ data: { session: {} } })
  mockUpdatePassword.mockRejectedValueOnce(new Error('private-provider-detail'))
  render(<UpdatePasswordPage />)

  const submit = screen.getByTestId('update-password-submit')
  await waitFor(() => expect(submit).toBeEnabled())
  for (const id of ['update-password-input', 'update-password-confirm-input']) {
    fireEvent.change(screen.getByTestId(id), { target: { value: 'example-input' } })
  }
  fireEvent.click(submit)
  expect(await screen.findByTestId('update-password-error')).toHaveTextContent(
    /^Authentication failed\. Please try again\.$/,
  )
  expect(log.mock.calls).toEqual([['[update-password] Password update failed']])
})
