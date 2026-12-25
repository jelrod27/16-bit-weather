/** Sign only known provider URLs at the server fetch boundary. Never return a
 * signed URL to a browser, include it in a cache key or log it on failure. */
export function openMeteoEndpoint(input: string | URL): string {
  const key = typeof window === 'undefined' && process.env.OPEN_METEO_API_KEY?.trim()
  if (!key) return String(input)
  const url = new URL(input)
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !['api.open-meteo.com', 'air-quality-api.open-meteo.com'].includes(url.hostname)) {
    throw new Error('Unexpected Open-Meteo host')
  }
  url.hostname = 'customer-' + url.hostname
  url.searchParams.set('apikey', key)
  return url.toString()
}
