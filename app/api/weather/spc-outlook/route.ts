import { NextResponse, type NextRequest } from 'next/server'
import { withApiRoute } from '@/lib/api/with-api-route'
import { getHighestSpcRiskAtPoint } from '@/lib/geo/spc-point-risk'
import { categoricalForecast } from '@/lib/services/spc-categorical'
import { fetchSPCOutlook, type SPCOutlookDay, type SPCOutlookType } from '@/lib/services/spc-outlook-service'
import { parseCoordinateLabel } from '@/lib/utils/coordinates'
import { filterEmptyGeometries } from './filter-empty-geometries'

const VALID_TYPES = new Set(['cat', 'torn', 'hail', 'wind'])

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const params = request.nextUrl.searchParams
    const dayParam = params.get('day') ?? '1'
    const type = params.get('type') ?? 'cat'
    const points = params.getAll('point')
    const point = points.length === 1 ? parseCoordinateLabel(points[0]) : null
    const fail = (status: number, error: string) => NextResponse.json({ error }, {
      status, headers: { ...rateLimitHeaders, 'Cache-Control': 'private, no-store' },
    })
    if (points.length && !point) return fail(400, 'Invalid point parameter. Use lat,lon in decimal degrees (WGS84).')
    if (!/^[123]$/.test(dayParam)) return fail(400, 'day must be 1, 2, or 3')
    if (!VALID_TYPES.has(type)) return fail(400, 'type must be cat, torn, hail, or wind')

    const day = Number(dayParam) as SPCOutlookDay
    const raw = await fetchSPCOutlook(day, type as SPCOutlookType)
    if (!raw) return fail(404, 'SPC outlook not available for this day')
    const now = Date.now()
    const forecast = type === 'cat' ? categoricalForecast(raw, day, now) : null
    if (type === 'cat' && !forecast) return fail(502, 'Invalid or outdated SPC outlook')

    const { geojson, noRiskLabel } = filterEmptyGeometries(raw)
    const pointRisk = point ? getHighestSpcRiskAtPoint(geojson, point.lat, point.lon) : null
    const period = raw.features[0]?.properties
    const ttl = forecast ? Math.min(300, Math.floor((Date.parse(forecast.displayUntil) - now) / 1000)) : 900
    return NextResponse.json({
      ...geojson, noRiskLabel, pointRisk, forecast,
      issued: forecast?.issued ?? (period?.ISSUE_ISO || period?.ISSUE),
      expires: forecast?.expires ?? (period?.EXPIRE_ISO || period?.EXPIRE),
    }, {
      headers: {
        ...rateLimitHeaders,
        'Cache-Control': point ? 'private, no-store' : `public, s-maxage=${ttl}`,
      },
    })
  }, { context: 'SPC Outlook API', errorMessage: 'Failed to fetch SPC outlook data', errorStatus: 502 })
}
