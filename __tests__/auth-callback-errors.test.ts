/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET } from '@/app/auth/callback/route'

const mockExchange = jest.fn()
jest.mock('next/headers', () => ({ cookies: async () => ({}) }))
jest.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { exchangeCodeForSession: mockExchange } }),
}))
jest.mock('@/lib/services/welcome-email-service', () => ({ maybeSendWelcomeEmail: jest.fn() }))

it.each([
  ['error=access_denied&error_description=private-detail', 'access_denied'],
  ['error=unknown&error_description=private-detail', 'auth_failed'],
  ['code=temporary', 'auth_failed'],
])('keeps provider text out of callback redirects for %s', async (query, expected) => {
  mockExchange.mockResolvedValue({ data: {}, error: { message: 'private-detail' } })
  const response = await GET(new NextRequest(`https://example.invalid/auth/callback?${query}`))
  expect(response.headers.get('location')).toBe(`https://example.invalid/auth?error=${expected}`)
})
