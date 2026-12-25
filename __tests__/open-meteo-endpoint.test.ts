/** @jest-environment node */
import { openMeteoEndpoint } from '@/lib/weather/open-meteo-endpoint'

const original = process.env.OPEN_METEO_API_KEY
afterEach(() => {
  if (original === undefined) delete process.env.OPEN_METEO_API_KEY
  else process.env.OPEN_METEO_API_KEY = original
})

it.each(['api', 'air-quality-api'])('routes %s to reserved capacity only with a configured server key', host => {
  const source = new URL('https://' + host + '.open-meteo.com/v1/forecast?latitude=1,2')
  delete process.env.OPEN_METEO_API_KEY
  expect(openMeteoEndpoint(source)).toBe(source.href)
  process.env.OPEN_METEO_API_KEY = 'local-test'
  const signed = new URL(openMeteoEndpoint(source))
  expect(signed.hostname).toBe('customer-' + source.hostname)
  expect(signed.searchParams.get('apikey')).toBe('local-test')
  expect(signed.searchParams.get('latitude')).toBe('1,2')
  expect(source.searchParams.has('apikey')).toBe(false)
})

it('refuses to send credentials to an unexpected or insecure host', () => {
  process.env.OPEN_METEO_API_KEY = 'local-test'
  expect(() => openMeteoEndpoint('http://api.open-meteo.com')).toThrow('Unexpected')
  expect(() => openMeteoEndpoint('https://api.open-meteo.com.example.org')).toThrow('Unexpected')
})
