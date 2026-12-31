/**
 * 16-Bit Weather Platform - NWS Alerts API Route
 *
 * Returns active NWS alerts with optional state filter, full detail, GeoJSON,
 * or point-based queries for the warnings command center.
 */

import { activityMode } from '@/lib/warnings/activity-mode'
import { isCurrentAlertTime, type ActivitySnapshot } from '@/lib/warnings/activity'
import { selectActiveAlerts } from '@/lib/warnings/active-alerts'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import {
  alertsToGeoJsonFeatureCollection,
  calculateWIS,
  countNwsProductTiers,
  countsFromAlerts,
  fetchActiveAlertsDetail,
  fetchHarmWarningAlerts,
  NwsPointOutOfBoundsError,
} from '@/lib/services/nws-alerts-service'
import { parseCoordinatePair } from '@/lib/utils/coordinates'
import { isUSLocation } from '@/lib/utils/location-utils'
import { loadCanonicalActiveAlerts } from '@/lib/bitwatch/ingest'
import { isSevereMonitorAlert } from '@/lib/services/severe-alert-filter'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { isExpectedUpstreamHttpError, logRouteError } from '@/lib/error-utils'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

function parsePoint(raw: string): { lat: number; lon: number } | null {
  const parts = raw.split(',')
  if (parts.length !== 2) return null
  return parseCoordinatePair(parts[0].trim(), parts[1].trim())
}

/** Set when the pin is outside NWS coverage, so an empty list is not "all clear". */
type AlertsCoverage = 'outside-nws'

const OUTSIDE_NWS = {
  details: [] as NWSAlertDetail[],
  freshness: 'live-fallback',
  coverage: 'outside-nws' as AlertsCoverage,
}

async function loadDetails(input: {
  harm: boolean
  point: { lat: number; lon: number } | null
}): Promise<{ details: NWSAlertDetail[]; freshness: string; coverage?: AlertsCoverage; activity?: ActivitySnapshot; checkedAt?: string }> {
  if (input.point) {
    // NWS only answers for US points; anything else is a 400, not an outage.
    if (!isUSLocation(input.point.lat, input.point.lon)) return OUTSIDE_NWS
    try {
      let checkedAt: string | undefined
      const live = await fetchActiveAlertsDetail({
        point: input.point,
        onCollection: time => { checkedAt = time ?? undefined },
      })
      const details = input.harm ? live.filter(isSevereMonitorAlert) : live
      return { details, freshness: 'live-fallback', checkedAt }
    } catch (error) {
      if (error instanceof NwsPointOutOfBoundsError) return OUTSIDE_NWS
      throw error
    }
  }

  const supabase = createServiceRoleSupabaseClient()
  const canonical = supabase ? await loadCanonicalActiveAlerts(supabase, undefined, { harmOnly: input.harm }) : null
  if (canonical?.freshness === 'unavailable') throw new ApiError(503, 'Warning update in progress')
  if (canonical?.freshness === 'fresh' || canonical?.freshness === 'retained') {
    const details = input.harm ? canonical.alerts.filter(isSevereMonitorAlert) : canonical.alerts
    const checkedAt = canonical.activity?.sourceAt
    return { details, freshness: canonical.freshness, activity: canonical.activity, checkedAt }
  }
  if (input.harm) {
    return { details: (await fetchHarmWarningAlerts()).filter(isSevereMonitorAlert), freshness: 'live-fallback' }
  }

  // Don't retry a current conflict against the same list. Once ingest stalls,
  // the old publication must not prevent recovery from a newer live feed.
  if (canonical?.activity?.complete === false && isCurrentAlertTime(canonical.activity.publishedAt, Date.now())) {
    return { details: canonical.alerts, freshness: 'retained' }
  }
  let checkedAt: string | undefined
  try {
    const live = await fetchActiveAlertsDetail({ onCollection: time => { checkedAt = time ?? undefined } })
    if (isCurrentAlertTime(checkedAt, Date.now()) && (live.length || !canonical?.alerts.length)) {
      return { details: live, freshness: 'live-fallback', checkedAt }
    }
    const cachedAt = canonical?.activity?.sourceAt
    if (live.length && (!canonical?.alerts.length || (checkedAt && (!cachedAt || Date.parse(checkedAt) > Date.parse(cachedAt))))) {
      return { details: live, freshness: 'retained' }
    }
  } catch (error) {
    if (!canonical?.alerts.length) throw error
  }
  return { details: canonical?.alerts ?? [], freshness: 'retained' }
}

export async function GET(request: NextRequest) {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
  try {
    const url = request.nextUrl
    const area = url.searchParams.get('area') ?? undefined
    const detail = url.searchParams.get('detail') === '1'
    const geojson = url.searchParams.get('geojson') === '1'
    const harm = url.searchParams.get('harm') === '1'
    const pointParams = url.searchParams.getAll('point')
    let point: { lat: number; lon: number } | null = null
    if (pointParams.length > 0) {
      point = pointParams.length === 1 ? parsePoint(pointParams[0]) : null
      if (!point) {
        return NextResponse.json(
          { error: 'Invalid point parameter; use lat,lon in decimal degrees (WGS84).' },
          { status: 400, headers: rateLimitHeaders },
        )
      }
    }

    let { details, freshness, coverage, activity, checkedAt } = await loadDetails({ harm, point })
    details = selectActiveAlerts(details)
    if (area) {
      details = details.filter((a) => a.areaDesc.toLowerCase().includes(area.toLowerCase()))
    }
    // Summary and map consumers cannot label individual retained warnings.
    // Older home clients pair an unfiltered harm list with an independent point
    // result. A 503 on an empty retained list would discard that local warning.
    const hubList = harm && !area && !point
    if (freshness === 'retained' && (!detail || geojson || (!details.length && !hubList))) {
      return NextResponse.json({ error: 'Current national alerts unavailable' }, {
        status: 503, headers: { ...rateLimitHeaders, 'Cache-Control': 'private, no-store' },
      })
    }
    const coverageField = coverage ? { coverage } : {}

    const summaries = details.map((d) => ({
      id: d.id,
      headline: d.headline,
      event: d.event,
      severity: d.severity,
      urgency: d.urgency,
      expires: d.expires,
      areaDesc: d.areaDesc,
    }))

    const counts = countsFromAlerts(summaries)
    const wis = calculateWIS(counts)
    const tiers = countNwsProductTiers(details)
    const wisMerged = { ...wis, ...tiers }

    // Provider requests retain their cache; response validity is checked on every read.
    const cacheControl = 'private, no-store'

    if (geojson) {
      const maxChars = point ? 12_000 : 2_500
      const fc = alertsToGeoJsonFeatureCollection(details, {
        maxDescriptionChars: maxChars,
        maxInstructionChars: maxChars,
      })
      return NextResponse.json(
        { ...fc, ...coverageField },
        { headers: { 'Cache-Control': cacheControl, ...rateLimitHeaders } },
      )
    }

    if (detail) {
      const national = !area && !point && !harm
      const mode = national ? await activityMode() : 'shadow'
      return NextResponse.json(
        { alerts: details, wis: wisMerged, total: details.length, freshness, ...coverageField,
          checkedAt,
          ...(national ? { activityMode: mode } : {}),
          ...(national && mode !== 'shadow' && activity?.segments === details.length ? { activity } : {}) },
        { headers: { 'Cache-Control': cacheControl, ...rateLimitHeaders } },
      )
    }

    return NextResponse.json(
      { alerts: summaries, wis: wisMerged, total: summaries.length, freshness, ...coverageField },
      { headers: { 'Cache-Control': cacheControl, ...rateLimitHeaders } },
    )
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (isExpectedUpstreamHttpError(error)) {
      throw new ApiError(502, 'Failed to fetch alerts')
    }
    logRouteError('Alerts API', error)
    return NextResponse.json({ error: 'Failed to fetch alerts' }, { status: 500 })
  }
  }, { context: 'Alerts API' })
}
