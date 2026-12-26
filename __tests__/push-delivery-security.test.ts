/** @jest-environment node */

import { Readable } from 'node:stream'
import { generateRequestDetails } from 'web-push'
import { sendSeverePushNotifications } from '@/lib/push/send'
import { requestPublicHttps } from '@/lib/security/public-https'
import type { SevereWeatherAlertPayload } from '@/lib/services/severe-alert-types'

jest.mock('@/lib/push/vapid', () => ({ getVapidConfig: () => ({ subject: 'mailto:test@example.com', publicKey: 'test', privateKey: 'test' }) }))
jest.mock('@/lib/security/public-https', () => ({ requestPublicHttps: jest.fn() }))
jest.mock('web-push', () => ({ generateRequestDetails: jest.fn((subscription: { endpoint: string }) => ({ endpoint: subscription.endpoint, headers: {}, body: Buffer.from('encrypted') })) }))

const payload: SevereWeatherAlertPayload = {
  alertId: 'alert', event: 'Tornado Warning', headline: 'Take shelter', severity: 'Extreme', urgency: 'Immediate',
  expires: '2099-01-01T00:00:00Z', areaDesc: 'Test', locationName: 'Test', savedLocationId: 'place', warningsHref: '/warnings',
}

function client(endpoints: string[]) {
  const selection = { data: endpoints.map((endpoint, i) => ({ id: `push-${i}`, endpoint, p256dh: 'key', auth: 'key' })), error: null }
  const load = jest.fn().mockResolvedValue(selection)
  const cleanup = jest.fn().mockResolvedValue({ error: null })
  const remove = jest.fn().mockReturnValue(Object.assign(Promise.resolve({ error: null }), { abortSignal: cleanup }))
  return {
    remove, load, cleanup,
    supabase: { from: () => ({
      select: () => ({ eq: () => Object.assign(Promise.resolve(selection), { abortSignal: load }) }),
      delete: () => ({ eq: remove }),
    }) },
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(requestPublicHttps).mockReset()
})

it.each([
  [500, 0],
  [30_000, 30],
  [7_200_000, 3600],
])('bounds the provider TTL with %i ms left in the warning', async (remaining, seconds) => {
  const { supabase } = client(['https://web.push.apple.com/push'])
  const now = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-01T12:00:00Z'))
  try {
    const expires = new Date(Date.now() + remaining).toISOString()
    jest.mocked(requestPublicHttps).mockResolvedValue(Object.assign(Readable.from([]), { statusCode: 201 }) as never)
    await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, { ...payload, expires })
    expect(generateRequestDetails).toHaveBeenCalledWith(
      expect.anything(), expect.any(String), expect.objectContaining({ TTL: seconds }),
    )
  } finally { now.mockRestore() }
})

it.each(['invalid', '2026-10-01T11:59:59Z', '2026-10-01T12:00:00Z'])(
  'skips an active warning whose expiry is invalid or elapsed (%s)',
  async (expires) => {
    const { supabase } = client(['https://web.push.apple.com/push'])
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-01T12:00:00Z'))
    try {
      const result = await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, {
        ...payload, phase: 'new', expires,
      })
      expect(result).toEqual({ sent: 0, failed: 0, retired: 0, skipped: true })
      expect(requestPublicHttps).not.toHaveBeenCalled()
    } finally { now.mockRestore() }
  },
)

it('uses a short lifetime for explicit ended notices even after the warning expires', async () => {
  const { supabase } = client(['https://web.push.apple.com/push'])
  jest.mocked(requestPublicHttps).mockResolvedValueOnce(Object.assign(Readable.from([]), { statusCode: 201 }) as never)
  const result = await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, {
    ...payload, phase: 'ended', expires: '2000-01-01T00:00:00Z',
  })
  expect(result.sent).toBe(1)
  expect(generateRequestDetails).toHaveBeenCalledWith(
    expect.anything(), expect.any(String), expect.objectContaining({ TTL: 60 }),
  )
})

it('recomputes the lifetime for each device and stops when the warning expires', async () => {
  const { supabase } = client([1, 2, 3].map(id => `https://web.push.apple.com/push/${id}`))
  const start = Date.parse('2026-10-01T12:00:00Z')
  const now = jest.spyOn(Date, 'now').mockReturnValue(start)
  let elapsed = 0
  jest.mocked(requestPublicHttps).mockImplementation(async () => {
    elapsed += 1_000
    now.mockReturnValue(start + elapsed)
    return Object.assign(Readable.from([]), { statusCode: 201 }) as never
  })
  try {
    const result = await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, {
      ...payload, expires: new Date(start + 1_800).toISOString(),
    })
    expect(result).toEqual({ sent: 2, failed: 0, retired: 0, skipped: false })
    expect(jest.mocked(generateRequestDetails).mock.calls.map(call => call[2]?.TTL)).toEqual([1, 0])
  } finally { now.mockRestore() }
})

it('retires previously stored untrusted endpoints without sending to them', async () => {
  const { supabase, remove } = client(['https://127.0.0.1/internal', 'https://attacker.example/push'])
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    expect(await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)).toEqual({ sent: 0, failed: 0, retired: 2, skipped: false })
    expect(requestPublicHttps).not.toHaveBeenCalled()
    expect(remove.mock.calls).toEqual([['id', 'push-0'], ['id', 'push-1']])
  } finally { log.mockRestore() }
})

it('applies the recipient deadline to subscription loading', async () => {
  const { supabase, load } = client([])
  const controller = new AbortController()
  const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)
  try {
    await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)
    expect(load).toHaveBeenCalledWith(controller.signal)
  } finally { timeout.mockRestore() }
})

it('applies the same recipient deadline to expired-subscription cleanup', async () => {
  const { supabase, load, cleanup } = client(['https://fcm.googleapis.com/expired'])
  const controller = new AbortController()
  const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)
  const response = Object.assign(Readable.from([]), { statusCode: 410 })
  jest.mocked(requestPublicHttps).mockResolvedValue(response as never)
  try {
    await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)
    expect(load).toHaveBeenCalledWith(controller.signal)
    expect(cleanup).toHaveBeenCalledWith(controller.signal)
  } finally { timeout.mockRestore() }
})

it.each([404, 410])('keeps guest ownership and retires HTTP %s subscriptions without delivery failures', async (statusCode) => {
  const { supabase, remove } = client(['https://fcm.googleapis.com/expired'])
  const response = Object.assign(Readable.from([]), { statusCode })
  jest.mocked(requestPublicHttps).mockResolvedValue(response as never)
  expect(await sendSeverePushNotifications(supabase as never, { guestSubscriberId: 'g1' }, payload)).toMatchObject({ sent: 0, failed: 0, retired: 1 })
  expect(remove).toHaveBeenCalledWith('id', 'push-0')
  expect(response.destroyed).toBe(true)
})

it('does not let many devices multiply a recipient deadline', async () => {
  const { supabase } = client(Array.from({ length: 20 }, (_, i) => `https://fcm.googleapis.com/push/${i}`))
  const controller = new AbortController()
  const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  jest.mocked(requestPublicHttps).mockImplementation(async (_endpoint, { signal }) => {
    expect(signal).toBe(controller.signal)
    controller.abort()
    throw new Error('deadline exceeded')
  })
  try {
    expect(await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)).toEqual({ sent: 0, failed: 20, retired: 0, skipped: false })
    expect(timeout).toHaveBeenCalledWith(3000)
    expect(requestPublicHttps).toHaveBeenCalledTimes(1)
  } finally { timeout.mockRestore(); log.mockRestore() }
})

it('accepts provider success without buffering or waiting for its response body', async () => {
  const { supabase } = client(['https://web.push.apple.com/push'])
  const response = Object.assign(new Readable({ read() {} }), { statusCode: 201 })
  jest.mocked(requestPublicHttps).mockResolvedValue(response as never)
  expect(await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)).toMatchObject({ sent: 1, failed: 0 })
  expect(response.destroyed).toBe(true)
})

it.each(['returned', 'thrown'])('reports a %s subscription lookup failure instead of a healthy skip', async (failure) => {
  const { supabase, load } = client([])
  if (failure === 'returned') load.mockResolvedValue({ data: null, error: { message: 'database unavailable' } })
  else load.mockRejectedValue(new Error('database unavailable'))
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    expect(await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)).toEqual({ sent: 0, failed: 1, retired: 0, skipped: false })
    expect(requestPublicHttps).not.toHaveBeenCalled()
  } finally { log.mockRestore() }
})

it('keeps a successfully read empty push list as a healthy skip', async () => {
  const { supabase } = client([])
  expect(await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)).toEqual({ sent: 0, failed: 0, retired: 0, skipped: true })
  expect(requestPublicHttps).not.toHaveBeenCalled()
})


it('reports actual provider errors as failures without retiring the subscription', async () => {
  const { supabase, remove } = client(['https://fcm.googleapis.com/push'])
  const response = Object.assign(Readable.from([]), { statusCode: 503 })
  jest.mocked(requestPublicHttps).mockResolvedValue(response as never)
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    expect(await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)).toEqual({ sent: 0, failed: 1, retired: 0, skipped: false })
    expect(remove).not.toHaveBeenCalled()
  } finally { log.mockRestore() }
})

it('does not count retired devices again when the remaining recipient deadline expires', async () => {
  const { supabase } = client(['https://fcm.googleapis.com/old', 'https://fcm.googleapis.com/new-1', 'https://fcm.googleapis.com/new-2'])
  const controller = new AbortController()
  const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)
  jest.mocked(requestPublicHttps).mockImplementation(async () => {
    controller.abort()
    return Object.assign(Readable.from([]), { statusCode: 410 }) as never
  })
  try {
    expect(await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)).toEqual({ sent: 0, failed: 2, retired: 1, skipped: false })
    expect(requestPublicHttps).toHaveBeenCalledTimes(1)
  } finally { timeout.mockRestore() }
})

it('keeps expired-device cleanup best effort when deletion fails', async () => {
  const { supabase, cleanup } = client(['https://fcm.googleapis.com/old'])
  cleanup.mockRejectedValue(new Error('cleanup unavailable'))
  jest.mocked(requestPublicHttps).mockResolvedValue(Object.assign(Readable.from([]), { statusCode: 410 }) as never)
  expect(await sendSeverePushNotifications(supabase as never, { userId: 'u1' }, payload)).toEqual({ sent: 0, failed: 0, retired: 1, skipped: false })
})
