/**
 * Unit tests for AuthForm signup success vs error alerts
 */

import React from 'react'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'

const mockPush = jest.fn()
const mockRefresh = jest.fn()

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
}))

const mockSignUp = jest.fn()
const mockSignIn = jest.fn()
const mockSignInWithProvider = jest.fn()

const mockSignInWithMagicLink = jest.fn()

jest.mock('@/lib/supabase/auth', () => ({
  signUp: (...args: unknown[]) => mockSignUp(...args),
  signIn: (...args: unknown[]) => mockSignIn(...args),
  signInWithProvider: (...args: unknown[]) => mockSignInWithProvider(...args),
  signInWithMagicLink: (...args: unknown[]) => mockSignInWithMagicLink(...args),
}))

import AuthForm from '@/components/auth/auth-form'

describe('AuthForm', () => {
  beforeEach(() => {
    mockPush.mockReset()
    mockRefresh.mockReset()
    mockSignUp.mockReset()
    mockSignIn.mockReset()
    mockSignInWithProvider.mockReset()
    mockSignInWithMagicLink.mockReset()
  })

  it('keeps the fallback separate from credentials and toggles in place after hydration', () => {
    render(<AuthForm mode="signin" next="/weather/london" />)
    const toggle = screen.getByTestId('auth-more-options-toggle')
    const fallback = toggle.closest('form')!
    expect(fallback).toHaveAttribute('action', '/auth')
    const email = screen.getByPlaceholderText(/enter your email/i)
    fireEvent.change(email, { target: { value: 'person@example.com' } })
    expect(Object.fromEntries(new FormData(fallback))).toEqual({
      mode: 'password', next: '/weather/london',
    })
    fireEvent.click(toggle)
    expect(screen.getByTestId('password-form')).toBeVisible()
    expect(screen.getByPlaceholderText(/enter your email/i)).toHaveValue('person@example.com')
    expect(Object.fromEntries(new FormData(fallback))).toEqual({ next: '/weather/london' })
    fireEvent.click(toggle)
    expect(screen.getByTestId('magic-link-form')).toBeVisible()
  })

  it('sends a magic link from the default email form', async () => {
    mockSignInWithMagicLink.mockResolvedValue({ data: {}, error: null })

    render(<AuthForm mode="signin" />)

    fireEvent.change(screen.getByPlaceholderText(/enter your email/i), {
      target: { value: 'new@example.com' },
    })
    fireEvent.click(screen.getByTestId('magic-link-submit'))

    await waitFor(() => {
      expect(mockSignInWithMagicLink).toHaveBeenCalled()
    })

    expect(screen.getByTestId('auth-success-alert')).toHaveTextContent(/check your email/i)
    expect(screen.queryByTestId('auth-error-alert')).not.toBeInTheDocument()
  })

  it('shows a success alert after signup without using the destructive error alert', async () => {
    mockSignUp.mockResolvedValue({ user: { id: 'user-1' }, error: null })

    render(<AuthForm mode="signup" />)

    // ?mode=signup opens the password form immediately
    expect(screen.getByTestId('password-form')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/enter your email/i), {
      target: { value: 'new@example.com' },
    })
    fireEvent.change(screen.getByPlaceholderText(/enter your password/i), {
      target: { value: 'longenough123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^sign up$/i }))

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalledWith({
        email: 'new@example.com',
        password: 'longenough123',
        captchaToken: undefined,
      })
    })

    expect(screen.getByTestId('auth-success-alert')).toBeInTheDocument()
    expect(screen.queryByTestId('auth-error-alert')).not.toBeInTheDocument()
    expect(screen.getByTestId('auth-success-alert')).toHaveTextContent(/check your email/i)
    expect(screen.queryByPlaceholderText(/full name/i)).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/username/i)).not.toBeInTheDocument()
  })

  it.each([true, false])('only redirects after password sign-in if still on the form (left=%s)', async (left) => {
    mockSignIn.mockResolvedValueOnce({ user: { id: 'user-1' }, error: null })
    const { unmount } = render(<AuthForm mode="signin" next="/weather/london" />)
    fireEvent.click(screen.getByTestId('auth-more-options-toggle'))
    fireEvent.change(screen.getByPlaceholderText(/enter your email/i), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByPlaceholderText(/enter your password/i), { target: { value: 'example-input' } })
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }))
    expect(mockSignIn).toHaveBeenCalledTimes(1)
    if (left) unmount()
    await act(async () => { await mockSignIn.mock.results[0].value })

    expect(mockPush).toHaveBeenCalledTimes(left ? 0 : 1)
    expect(mockRefresh).toHaveBeenCalledTimes(left ? 0 : 1)
    if (!left) expect(mockPush).toHaveBeenCalledWith('/weather/london')
  })

  it('shows a destructive alert for sign-in errors', async () => {
    mockSignIn.mockResolvedValue({
      user: null,
      error: { code: 'invalid_credentials', message: 'provider diagnostics' },
    })

    render(<AuthForm mode="signin" initialError="OAuth failed" />)

    expect(screen.getByTestId('auth-error-alert')).toHaveTextContent(/oauth failed/i)

    // Password form lives behind the "More options" toggle now
    fireEvent.click(screen.getByTestId('auth-more-options-toggle'))

    fireEvent.change(screen.getByPlaceholderText(/enter your email/i), {
      target: { value: 'bad@example.com' },
    })
    fireEvent.change(screen.getByPlaceholderText(/enter your password/i), {
      target: { value: 'wrongpass123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }))

    await waitFor(() => {
      expect(screen.getByTestId('auth-error-alert')).toHaveTextContent(/invalid login credentials/i)
    })
  })
})
