import { providerOrigin } from '../../lib/weather/open-meteo-routes'

const allowed = new Set([
  'latitude', 'longitude', 'current', 'hourly', 'daily', 'models', 'timezone', 'timeformat',
  'temperature_unit', 'wind_speed_unit', 'precipitation_unit', 'minutely_15',
  'forecast_minutely_15', 'forecast_days', 'past_days', 'forecast_hours',
])

function validQuery(url: URL) {
  if (url.search.length > 8192) return false
  const params = url.searchParams
  for (const [name] of params) {
    if (!allowed.has(name) || params.getAll(name).length !== 1) return false
  }
  const lat = params.get('latitude')?.split(',')
  const lon = params.get('longitude')?.split(',')
  return lat && lon && lat.length === lon.length && lat.length <= 80 &&
    lat.every(n => n.trim() && Math.abs(Number(n)) <= 90) &&
    lon.every(n => n.trim() && Math.abs(Number(n)) <= 180)
}

function denied(status: number) {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
}

export default {
  async fetch(request: Request, env: { OPEN_METEO_WORKER_TOKEN?: string; LIGHTHOUSE_ONLY?: string }): Promise<Response> {
    const token = env.OPEN_METEO_WORKER_TOKEN
    if (!token || request.headers.get('Authorization') !== 'Bearer ' + token) return denied(403)
    if (request.method !== 'GET') return denied(405)
    const url = new URL(request.url)
    const origin = providerOrigin(url.pathname)
    if (!origin || !validQuery(url)) return denied(400)

    // The CI credential can only exercise the single New York audit location.
    if (env.LIGHTHOUSE_ONLY === '1') {
      const lat = Number(url.searchParams.get('latitude'))
      const lon = Number(url.searchParams.get('longitude'))
      if (!(Math.abs(lat - 40.71) < 0.05 && Math.abs(lon + 74.01) < 0.05)) return denied(403)
    }

    // Start with clean headers. The bearer token and visitor cookies must stay here.
    const upstream = await fetch(origin + url.pathname + url.search, {
      headers: { Accept: 'application/json', 'User-Agent': '16-Bit-Weather/forecast' },
      redirect: 'manual',
      cache: 'no-store',
    })
    if (upstream.status >= 300 && upstream.status < 400) return denied(502)
    const headers = new Headers({ 'Cache-Control': 'no-store' })
    for (const name of ['Content-Type', 'Retry-After', 'Date']) {
      const value = upstream.headers.get(name)
      if (value) headers.set(name, value)
    }
    return new Response(upstream.body, { status: upstream.status, headers })
  },
}
