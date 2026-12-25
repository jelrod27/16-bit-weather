/** @jest-environment node */
import { getCache } from '@vercel/functions'
import { corridorDeadline, providerDeadline, requestWithBackoff } from '@/lib/weather/open-meteo-backoff'

jest.mock('@vercel/functions', () => ({ getCache: jest.fn() }))

it('shares refusals across instances and defers bulk work without blocking other pins', async () => {
  const shared = new Map<string, number>()
  const deployment = process.env.VERCEL_DEPLOYMENT_ID
  const cache = {
    get: async (key: string) => shared.get(key),
    set: async (key: string, value: number) => { shared.set(key, value) },
  }
  jest.mocked(getCache).mockReturnValue(cache as unknown as ReturnType<typeof getCache>)
  jest.useFakeTimers()
  try {
    process.env.VERCEL_DEPLOYMENT_ID = 'test-release'
    const send = jest.fn().mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '91' } }))
      .mockResolvedValue(new Response('ok'))
    const retryAt = Date.now() + 91_000
    await expect(requestWithBackoff('forecast-a', send)).rejects.toMatchObject({ retryAt })
    expect(await corridorDeadline()).toBe(retryAt)
    await jest.isolateModulesAsync(async () => {
      const runtime = await import('@vercel/functions')
      jest.mocked(runtime.getCache).mockReturnValue(cache as unknown as ReturnType<typeof getCache>)
      const cold = await import('@/lib/weather/open-meteo-backoff')
      expect(await cold.corridorDeadline()).toBe(retryAt)
      await expect(cold.requestWithBackoff('forecast-a', send)).rejects.toMatchObject({ retryAt })
      expect(send).toHaveBeenCalledTimes(1)
      await cold.requestWithBackoff('radar-b', send)
      expect(send).toHaveBeenCalledTimes(2)
    })
    process.env.VERCEL_DEPLOYMENT_ID = 'other-release'
    expect(await corridorDeadline()).toBe(0)
    process.env.VERCEL_DEPLOYMENT_ID = 'test-release'
    jest.advanceTimersByTime(91_001)
    await requestWithBackoff('forecast-a', send)
    expect(send).toHaveBeenCalledTimes(3)
  } finally {
    jest.useRealTimers()
    if (deployment === undefined) delete process.env.VERCEL_DEPLOYMENT_ID
    else process.env.VERCEL_DEPLOYMENT_ID = deployment
  }
})

it('honors absolute dates and uses a one minute fallback for malformed deadlines', () => {
  const date = new Date(Date.now() + 120_000).toUTCString()
  expect(providerDeadline(date)).toBe(Date.parse(date))
  expect(providerDeadline('invalid')).toBeGreaterThanOrEqual(Date.now() + 59_900)
})

it('defers repeated 503s for the same request, honours Retry-After and recovers', async () => {
  jest.useFakeTimers()
  try {
    const send = jest.fn().mockResolvedValueOnce(new Response(null, { status: 503, headers: { 'Retry-After': '23' } }))
      .mockResolvedValue(new Response('ok'))
    const retryAt = Date.now() + 23_000
    await expect(requestWithBackoff('denver', send)).rejects.toMatchObject({ retryAt })
    jest.advanceTimersByTime(22_999)
    await expect(requestWithBackoff('denver', send)).rejects.toMatchObject({ retryAt })
    expect(send).toHaveBeenCalledTimes(1)
    await requestWithBackoff('boulder', send)
    jest.advanceTimersByTime(1)
    await requestWithBackoff('denver', send)
    expect(send).toHaveBeenCalledTimes(3)
  } finally { jest.useRealTimers() }
})

it('pauses after an upstream timeout but ignores a browser cancellation', async () => {
  jest.useFakeTimers()
  try {
    const send = jest.fn().mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'))
      .mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'))
      .mockResolvedValue(new Response('ok'))
    await expect(requestWithBackoff('rain', send)).rejects.toMatchObject({ name: 'AbortError' })
    const retryAt = Date.now() + 15_000
    await expect(requestWithBackoff('rain', send)).rejects.toMatchObject({ retryAt })
    await expect(requestWithBackoff('rain', send)).rejects.toMatchObject({ retryAt })
    jest.advanceTimersByTime(15_000)
    await requestWithBackoff('rain', send)
    expect(send).toHaveBeenCalledTimes(3)
  } finally { jest.useRealTimers() }
})
