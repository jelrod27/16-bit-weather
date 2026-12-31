'use client'

import { useEffect, useMemo, useState } from 'react'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { activeAreas, AREA_COLORS, type WeatherAreas } from '@/lib/aviation/weather-areas'

interface WeatherLayersProps {
  map: MapLibreMap | null
  weather: WeatherAreas | null
  fetchedAt: number | null
  loading: boolean
  inspected: string[]
  onInspect: (ids: string[]) => void
}

export default function WeatherLayers({
  map, weather, fetchedAt, loading, inspected, onInspect,
}: WeatherLayersProps): React.JSX.Element {
  const [enabled, setEnabled] = useState({ SIGMET: true, AIRMET: true })
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = window.setInterval(tick, 30_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  const stale = !!fetchedAt && now - fetchedAt > 10 * 60_000
  const current = useMemo(() => weather && !stale ? activeAreas(weather, Math.max(now, fetchedAt ?? 0)) : null,
    [weather, now, stale, fetchedAt])
  const visible = useMemo(() => current?.areas.filter(area => enabled[area.properties.type]) ?? [],
    [current, enabled])
  useEffect(() => {
    map?.getSource<GeoJSONSource>('advisories')?.setData({ type: 'FeatureCollection', features: visible })
  }, [map, visible])

  const details = visible.filter(area => inspected.includes(area.properties.id))
  const status = stale ? 'Stale data hidden'
    : !current ? loading ? 'Loading advisories…' : 'Advisories unavailable'
    : !current.complete ? 'Incomplete coverage'
    : !current.areas.length ? 'No active areas reported'
    : visible.length ? 'Select a shaded area for details' : 'Layers off'

  return (
    <div className="border-b border-border bg-card px-3 py-2 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-base font-bold">Air traffic &amp; weather</h2>
        <div className="flex gap-4 text-sm">
          {(['SIGMET', 'AIRMET'] as const).map(type => (
            <label key={type} className="flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold">
              <input type="checkbox" className="size-4" checked={enabled[type]}
                style={{ accentColor: AREA_COLORS[type] }}
                onChange={() => {
                  setEnabled(prev => ({ ...prev, [type]: !prev[type] }))
                  onInspect([])
                }} />
              <span className={type === 'SIGMET' ? 'border-b-2' : 'border-b-2 border-dashed'}
                style={{ borderColor: AREA_COLORS[type] }}>
                {type === 'AIRMET' ? 'G-AIRMET' : type}
              </span>
              <span className="font-normal tabular-nums text-muted-foreground">
                {current ? current.areas.filter(area => area.properties.type === type).length : '—'}
              </span>
            </label>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground" role="status">
        NOAA AWC · US SIGMETs &amp; CONUS G-AIRMETs
        {fetchedAt ? ` · ${new Date(fetchedAt).toISOString().slice(11, 16)} UTC` : ''} · {status}
      </p>
      {visible.length > 0 && (
        <select
          className="mt-2 min-h-11 w-full min-w-0 rounded border border-border bg-card px-2 text-sm"
          aria-label="Inspect weather advisory"
          value={details.length === 1 ? details[0].properties.id : ''}
          onChange={event => onInspect(event.target.value ? [event.target.value] : [])}
        >
          <option value="">Choose an advisory for details</option>
          {visible.map(({ properties: p }, index) => (
            <option key={p.id} value={p.id}>
              {index + 1}. {p.type === 'AIRMET' ? 'G-AIRMET' : 'SIGMET'} — {p.hazard} · Expires {p.validTo.slice(11, 16)} UTC
            </option>
          ))}
        </select>
      )}
      {details.length > 0 && (
        <div className="mt-2 flex justify-between gap-2 border-t border-border pt-2 text-xs">
          <ul aria-live="polite" className="space-y-1">
            {details.map(({ properties: p }) => (
              <li key={p.id}>
                <strong>{p.type === 'AIRMET' ? 'G-AIRMET' : 'SIGMET'} · {p.hazard}</strong>
                {p.type === 'AIRMET' ? ' · Snapshot ' : ' · Valid from '}
                {p.validFrom.slice(11, 16)} UTC · Expires {p.validTo.slice(11, 16)} UTC
              </li>
            ))}
          </ul>
          <button type="button" className="min-h-11 self-start underline" onClick={() => onInspect([])}>Dismiss</button>
        </div>
      )}
    </div>
  )
}
