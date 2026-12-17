import { NextResponse, type NextRequest } from 'next/server'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import { readRainfallOutlook, type RainfallOutlook } from '@/lib/radar/rainfall-outlook'

// The WPC GeoJSON file includes dated "None Expected" markers omitted by ArcGIS.
const WPC = 'https://www.wpc.ncep.noaa.gov/exper/eromap/geojson'

async function fetchOutlook(url: string, day: number, options: RequestInit): Promise<RainfallOutlook> {
  const response = await fetch(url, options)
  if (!response.ok) throw new ApiError(502, 'WPC outlook unavailable.')
  return readRainfallOutlook(await response.json(), day)
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const day = request.nextUrl.searchParams.get('day') ?? ''
    if (!/^[1-5]$/.test(day)) throw new ApiError(400, 'Choose a day from 1 to 5.')
    const url = WPC + '/Day' + day + '_Latest.geojson'
    const signal = AbortSignal.timeout(8000)
    const cached = await fetchOutlook(url, Number(day), { signal, next: { revalidate: 300 } })
    // An outlook can expire before the five-minute Next.js fetch cache does.
    const data = cached.end <= Date.now()
      ? await fetchOutlook(url, Number(day), { signal, cache: 'no-store' })
      : cached
    const ttl = Math.max(0, Math.min(300, Math.floor((data.end - Date.now()) / 1000)))
    const cacheControl = ttl > 0 ? 'public, s-maxage=' + ttl : 'no-store'
    return NextResponse.json(data, { headers: { ...rateLimitHeaders, 'Cache-Control': cacheControl } })
  }, { errorStatus: 502, errorMessage: 'WPC outlook or validity unavailable.' })
}
