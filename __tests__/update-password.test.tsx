import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import UpdatePasswordPage from '@/app/auth/update-password/page'

const mockGetSession = jest.fn()
const mockUpdatePassword = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({}) }))
jest.mock('@/lib/supabase/client', () => ({
  supabase: { auth: { getSession: () => mockGetSession() } },
}))
jest.mock('@/lib/supabase/auth', () => ({
  updatePassword: (password: string) => mockUpdatePassword(password),
}))

afterEach(() => {
  jest.restoreAllMocks()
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
