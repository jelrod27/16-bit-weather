/** @jest-environment node */
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/cron/newsletter-fallback/route'
import { logRouteError } from '@/lib/error-utils'
import vercelConfig from '../vercel.json'

jest.mock('@/lib/error-utils', () => ({ logRouteError: jest.fn() }))
jest.mock('@/lib/services/weather-rate-limiter', () => ({ rateLimitRequest: jest.fn() }))

const originalCronSecret = process.env.CRON_SECRET
const originalDispatchToken = process.env.NEWSLETTER_DISPATCH_TOKEN

function request(token = 'test-cron-secret'): NextRequest {
  return new NextRequest('https://example.test/api/cron/newsletter-fallback', {
    headers: { authorization: `Bearer ${token}` },
  })
}

beforeEach(() => {
  process.env.CRON_SECRET = 'test-cron-secret'
  process.env.NEWSLETTER_DISPATCH_TOKEN = 'test-dispatch-token'
  jest.useFakeTimers({ now: new Date('2026-11-29T16:27:00Z') })
})

afterEach(() => {
  if (originalCronSecret === undefined) delete process.env.CRON_SECRET
  else process.env.CRON_SECRET = originalCronSecret
  if (originalDispatchToken === undefined) delete process.env.NEWSLETTER_DISPATCH_TOKEN
  else process.env.NEWSLETTER_DISPATCH_TOKEN = originalDispatchToken
  jest.restoreAllMocks()
  jest.clearAllMocks()
  jest.useRealTimers()
})

it('registers two independent fallback attempts on each edition day', () => {
  expect(vercelConfig.crons).toContainEqual({
    path: '/api/cron/newsletter-fallback',
    schedule: '27 16,19 * * 0,3',
  })
})

it.each([
  ['2026-11-29', 'sunday'],
  ['2026-12-02', 'wednesday'],
])('dispatches the %s edition even when GitHub has not started a scheduled run', async (editionDate, cadence) => {
  jest.setSystemTime(new Date(`${editionDate}T16:27:00Z`))
  const dispatch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ workflow_run_id: 1234 }))

  const response = await GET(request())

  expect(dispatch).toHaveBeenCalledTimes(1)
  expect(dispatch).toHaveBeenCalledWith(
    `https://api.github.com/repos/jelrod27/Weather-application-/actions/workflows/newsletter-${cadence}.yml/dispatches`,
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer test-dispatch-token' }),
      body: JSON.stringify({ ref: 'main', inputs: { edition_date: editionDate } }),
    }),
  )
  expect(response.status).toBe(202)
  expect(await response.json()).toEqual({ cadence, editionDate, runId: 1234 })
})

it('skips unrelated days without contacting GitHub', async () => {
  jest.setSystemTime(new Date('2026-11-30T00:01:00Z'))
  const dispatch = jest.spyOn(globalThis, 'fetch')

  const response = await GET(request())

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ skipped: true })
  expect(dispatch).not.toHaveBeenCalled()
})

it('requires cron authentication and a dispatch credential', async () => {
  const dispatch = jest.spyOn(globalThis, 'fetch')
  expect((await GET(request('wrong-token'))).status).toBe(401)

  delete process.env.NEWSLETTER_DISPATCH_TOKEN
  expect((await GET(request())).status).toBe(503)
  expect(dispatch).not.toHaveBeenCalled()
})

it('reports a refused GitHub request without logging the upstream response body', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('upstream body', { status: 403 }))

  const response = await GET(request())

  expect(response.status).toBe(502)
  expect(await response.json()).toEqual({ error: 'Newsletter dispatch failed' })
  expect(logRouteError).toHaveBeenCalledWith('cron/newsletter-fallback', new Error('GitHub dispatch returned HTTP 403'))
})

it('reports an unconfirmed dispatch when GitHub returns a malformed response', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('upstream body'))

  const response = await GET(request())

  expect(response.status).toBe(502)
  expect(logRouteError).toHaveBeenCalledWith('cron/newsletter-fallback', new Error('GitHub dispatch did not return a run ID'))
})
