/** @jest-environment node */
import { openMeteoRequest } from '@/lib/weather/open-meteo-endpoint'
import worker from '@/workers/open-meteo'

const origin = 'https://preview.test.workers.dev'
const token = 'example-preview-credential'
const query = '?latitude=1,2&longitude=3,4&current=temperature_2m'
const forecast = 'https://api.open-meteo.com/v1/forecast' + query
const env = { OPEN_METEO_WORKER_TOKEN: token }
const original = process.env

beforeEach(() => {
  process.env = { ...original, ...env, VERCEL_ENV: 'preview', OPEN_METEO_WORKER_ORIGIN: origin }
  delete process.env.OPEN_METEO_API_KEY
  delete process.env.OPEN_METEO_TRANSPORT
})
afterEach(() => {
  process.env = original
  jest.restoreAllMocks()
})

it.each(['production', 'development'])('leaves %s direct even if configured', stage => {
  process.env.VERCEL_ENV = stage
  expect(openMeteoRequest(forecast, {})).toEqual([forecast, {}])
})

it('preserves unconfigured previews and isolates paid capacity', () => {
  delete process.env.OPEN_METEO_WORKER_TOKEN
  expect(() => openMeteoRequest(forecast, {})).toThrow('configuration')
  delete process.env.OPEN_METEO_WORKER_ORIGIN
  expect(openMeteoRequest(forecast, {})).toEqual([forecast, {}])
  process.env.OPEN_METEO_API_KEY = 'example'
  process.env.OPEN_METEO_WORKER_TOKEN = token
  const [url, options] = openMeteoRequest(forecast, {})
  expect(new URL(url).hostname).toBe('customer-api.open-meteo.com')
  expect(options).toEqual({})
})

it('rejects host and path substitution, insecure targets and provider keys', () => {
  for (const url of ['https://example.org/v1/forecast', forecast + '&apikey=example',
    forecast.replace('forecast', 'air-quality'), forecast.replace('https:', 'http:')]) {
    expect(() => openMeteoRequest(url, {})).toThrow('Unexpected')
  }
  process.env.OPEN_METEO_WORKER_ORIGIN = origin + '.example.org'
  expect(() => openMeteoRequest(forecast, {})).toThrow('configuration')
})

it.each([forecast, 'https://air-quality-api.open-meteo.com/v1/air-quality' + query])(
  'sends only the original query to %s and propagates backoff without retries', async source => {
    const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('quota', {
      status: 429, headers: { 'Retry-After': '120', 'Set-Cookie': 'private' },
    }))
    const [url, options] = openMeteoRequest(source, { headers: { Cookie: 'private' }, timeoutMs: 4000 })
    expect(url).toBe(origin + new URL(source).pathname + query)
    expect(options).toMatchObject({ redirect: 'error', timeoutMs: 4000 })
    const result = await worker.fetch(new Request(url, options), env)
    expect(upstream).toHaveBeenCalledTimes(1)
    const [target, init] = upstream.mock.calls[0]
    expect(target).toBe(source)
    expect(init?.redirect).toBe('manual')
    expect(new Headers(init?.headers).has('Authorization')).toBe(false)
    expect(new Headers(init?.headers).has('Cookie')).toBe(false)
    expect(result.status).toBe(429)
    expect(result.headers.get('Retry-After')).toBe('120')
    expect(result.headers.has('Set-Cookie')).toBe(false)
    expect(await result.text()).toBe('quota')
  })

it('blocks anonymous use, arbitrary targets, oversized batches and redirects', async () => {
  const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(Response.redirect('https://example.org'))
  const headers = { Authorization: 'Bearer ' + token }
  const url = origin + '/v1/forecast' + query
  expect((await worker.fetch(new Request(url), env)).status).toBe(403)
  expect((await worker.fetch(new Request(url, { headers }), {})).status).toBe(403)
  expect((await worker.fetch(new Request(url, { headers, method: 'POST' }), env)).status).toBe(405)
  const huge = Array(81).fill(1).join(',')
  for (const invalid of [origin + '/other', url + '&url=example', url + '&latitude=0',
    url.replace('1,2', '91'), origin + '/v1/forecast?latitude=' + huge + '&longitude=' + huge]) {
    expect((await worker.fetch(new Request(invalid, { headers }), env)).status).toBe(400)
  }
  expect(upstream).not.toHaveBeenCalled()
  expect((await worker.fetch(new Request(url, { headers }), env)).status).toBe(502)
})

it.each(['production', 'preview', 'ci'])('activates and rolls back the relay on %s', stage => {
  if (stage === 'ci') delete process.env.VERCEL_ENV
  else process.env.VERCEL_ENV = stage
  process.env.OPEN_METEO_TRANSPORT = 'worker'
  const [url, options] = openMeteoRequest(forecast, { cache: 'no-store' })
  expect(new URL(url).origin).toBe(origin)
  expect(new Headers(options.headers).get('authorization')).toBe('Bearer ' + token)
  process.env.OPEN_METEO_TRANSPORT = 'direct'
  expect(openMeteoRequest(forecast, {})).toEqual([forecast, {}])
})

it('never silently falls through an invalid deployment to the direct endpoint', () => {
  process.env.VERCEL_ENV = 'production'
  delete process.env.OPEN_METEO_WORKER_TOKEN
  delete process.env.OPEN_METEO_WORKER_ORIGIN
  process.env.OPEN_METEO_TRANSPORT = 'worker'
  expect(() => openMeteoRequest(forecast, {})).toThrow('configuration')
  process.env.OPEN_METEO_TRANSPORT = 'typo'
  expect(() => openMeteoRequest(forecast, {})).toThrow('transport')
})

it('restricts the Lighthouse relay to the audit location including rounded radar coordinates', async () => {
  const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}'))
  const run = (coords: string) => worker.fetch(new Request(origin + '/v1/forecast?' + coords, {
    headers: { Authorization: 'Bearer ' + token },
  }), { ...env, LIGHTHOUSE_ONLY: '1' })
  expect((await run('latitude=40.71&longitude=-74.01')).status).toBe(200)
  expect((await run('latitude=40.71,32&longitude=-74.01,15')).status).toBe(403)
  expect((await run('latitude=35&longitude=-74.01')).status).toBe(403)
  expect(upstream).toHaveBeenCalledTimes(1)
})
