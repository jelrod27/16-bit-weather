/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET } from '@/app/auth/callback/route'

const mockExchange = jest.fn()
jest.mock('next/headers', () => ({ cookies: async () => ({}) }))
jest.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { exchangeCodeForSession: mockExchange } }),
}))
jest.mock('@/lib/services/welcome-email-service', () => ({ maybeSendWelcomeEmail: jest.fn() }))

afterEach(() => {
  jest.restoreAllMocks()
})

it.each([
  ['error=access_denied&error_description=private-detail', 'access_denied', 'Provider error'],
  ['error=unknown&error_description=private-detail', 'auth_failed', 'Provider error'],
  ['code=temporary', 'auth_failed', 'Code exchange failed'],
])('keeps provider text out of callback redirects and logs for %s', async (query, expected, operation) => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  mockExchange.mockResolvedValue({ data: {}, error: { code: 'private-code', message: 'private-detail' } })
  const response = await GET(new NextRequest(`https://example.invalid/auth/callback?${query}`))
  expect(response.headers.get('location')).toBe(`https://example.invalid/auth?error=${expected}`)
  expect(log.mock.calls).toEqual([[`[Auth Callback] ${operation}`, expected]])
})
