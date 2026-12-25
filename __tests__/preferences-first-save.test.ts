/** @jest-environment node */
import { NextRequest } from 'next/server'
import { PUT } from '@/app/api/user/preferences/route'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { DEFAULT_THEME } from '@/lib/theme-config'

jest.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: jest.fn() }))
jest.mock('@/lib/services/severe-alert-subscription-sync', () => ({ trySyncSevereAlertSubscriptions: jest.fn() }))
jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: async () => ({ allowed: true, headers: {} }),
}))
jest.mock('@/lib/error-utils', () => ({ logRouteError: jest.fn() }))

function setup(user: { id: string } | null = { id: 'owner' }) {
  const table = {
    update: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    single: jest.fn().mockResolvedValue({ data: { user_id: 'owner', wind_unit: 'kmh' }, error: null }),
  }
  const client = {
    from: jest.fn().mockReturnValue(table),
    auth: { getUser: async () => ({ data: { user } }) },
  }
  jest.mocked(createServerSupabaseClient).mockResolvedValue(client as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>)
  return table
}

function save(body: object) {
  return PUT(new NextRequest('http://localhost/api/user/preferences', { method: 'PUT', body: JSON.stringify(body) }))
}

it('creates missing preferences using the signed-in user, defaults and validated changes', async () => {
  const table = setup()
  const result = await save({ wind_unit: 'kmh', notifications_enabled: false })
  expect(result.status).toBe(200)
  expect(table.eq).toHaveBeenCalledWith('user_id', 'owner')
  expect(table.insert).toHaveBeenCalledWith({
    user_id: 'owner', theme: DEFAULT_THEME, temperature_unit: 'fahrenheit',
    wind_unit: 'kmh', auto_location: false, notifications_enabled: false,
  })
})

it('updates just the selected settings when two first saves race', async () => {
  const table = setup()
  table.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: { theme: 'nord', wind_unit: 'kmh' }, error: null })
  table.single.mockResolvedValue({ data: null, error: { code: '23505' } })
  const result = await save({ wind_unit: 'kmh' })
  expect(result.status).toBe(200)
  expect(table.update).toHaveBeenCalledTimes(2)
  expect(table.update).toHaveBeenLastCalledWith({ wind_unit: 'kmh' })
  expect(table.insert).toHaveBeenCalledTimes(1)
})

it('does not treat a failed update as a missing row', async () => {
  const table = setup()
  table.maybeSingle.mockResolvedValue({ data: null, error: { code: '42501' } })
  expect((await save({ wind_unit: 'kmh' })).status).toBe(500)
  expect(table.insert).not.toHaveBeenCalled()
})

it('rejects anonymous or user-supplied ownership changes before writing', async () => {
  const guest = setup(null)
  expect((await save({ wind_unit: 'kmh' })).status).toBe(401)
  expect(guest.update).not.toHaveBeenCalled()
  const owner = setup()
  expect((await save({ user_id: 'other', wind_unit: 'kmh' })).status).toBe(400)
  expect(owner.update).not.toHaveBeenCalled()
  expect(owner.insert).not.toHaveBeenCalled()
})
