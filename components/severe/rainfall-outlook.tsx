'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Map from 'ol/Map'
import View from 'ol/View'
import GeoJSON from 'ol/format/GeoJSON'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import { fromLonLat } from 'ol/proj'
import VectorSource from 'ol/source/Vector'
import XYZ from 'ol/source/XYZ'
import { Fill, Stroke, Style } from 'ol/style'
import 'ol/ol.css'
import { useActivePin } from '@/hooks/use-active-pin'
import { useRemoteData } from '@/hooks/useRemoteData'
import { CARTO_VOYAGER_XYZ_URL } from '@/lib/maps/carto-basemap'
import { parseRadarCoordinateTarget } from '@/lib/radar/radar-location-target'
import { RAIN_RISKS, rainfallAtPoint, type RainfallOutlook } from '@/lib/radar/rainfall-outlook'

function stamp(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
}

export default function RainfallPanel(): React.JSX.Element {
  const [day, setDay] = useState(1)
  const [now, setNow] = useState(Date.now)
  const target = useRef<HTMLDivElement>(null)
  const source = useRef<VectorSource | null>(null)
  const query = useSearchParams()
  const coords = parseRadarCoordinateTarget(query)
  const saved = useActivePin()
  const place = coords ? { lat: coords.latitude, lon: coords.longitude, label: query.get('label') || coords.label } : saved
  const key = '/api/weather/rainfall-outlook?day=' + day
  const { data, error, isLoading, refresh } = useRemoteData<RainfallOutlook>({
    key, cacheTtlMs: 300000, refreshMs: 300000,
    fetcher: async signal => {
      const response = await fetch(key, { signal })
      if (!response.ok) throw new Error('Outlook unavailable')
      return response.json()
    },
  })
  const result = data?.day === day ? data : null
  const current = result && result.end > now ? result : null

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!target.current) return
    const polygons = new VectorSource()
    source.current = polygons
    const map = new Map({
      target: target.current,
      view: new View({ center: fromLonLat([-96, 38]), zoom: 3 }),
      layers: [
        new TileLayer({ source: new XYZ({ url: CARTO_VOYAGER_XYZ_URL, attributions: '© CARTO © OpenStreetMap' }) }),
        new VectorLayer({ source: polygons, style: feature => {
          const rank = Number(feature.get('dn'))
          const color = RAIN_RISKS[rank].color
          return new Style({ fill: new Fill({ color: color + '80' }), stroke: new Stroke({ color, width: 2 }), zIndex: rank })
        } }),
      ],
    })
    map.getView().fit([...fromLonLat([-125, 24]), ...fromLonLat([-66, 50])], { padding: [10, 10, 10, 10] })
    return () => { source.current = null; map.dispose() }
  }, [])
  useEffect(() => {
    source.current?.clear()
    if (current) source.current?.addFeatures(new GeoJSON().readFeatures({
      type: 'FeatureCollection', features: current.features,
    }, { featureProjection: 'EPSG:3857' }))
  }, [current])

  return (
    <section id="rainfall" className="scroll-mt-24 space-y-3 rounded-lg border border-border bg-card p-4 text-sm">
      <h2 className="text-xl font-bold">Excessive Rainfall Outlook</h2>
      <p>WPC estimates the chance that rain will exceed flash flood guidance within 25 miles of a point in the contiguous US.</p>
      <div className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-pressed={n === day} onClick={() => setDay(n)}
          className="min-h-11 rounded border border-border font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground">Day {n}</button>)}
      </div>
      <div role="status">
        {isLoading ? 'Loading rainfall outlook…' : error || !result ? 'Outlook unavailable for this day.'
          : !current ? 'Outlook expired. Updated forecast pending.'
            : <><p>{current.experimental && 'Experimental · '}Issued {stamp(current.issued)}</p>
              <p>Valid {stamp(current.start)} – {stamp(current.end)}</p>
              {!place && !current.features.length && <p>WPC outlines no excessive rainfall areas for this period.</p>}
              {place && <p className="font-bold">{place.label} · {rainfallAtPoint(current, place.lat, place.lon, now)}</p>}</>}
        {!current && !isLoading && <button onClick={refresh} className="ml-2 underline">Retry</button>}
      </div>
      <div className="relative">
        <div ref={target} tabIndex={0} aria-label="WPC rainfall outlook map" className="h-80 w-full rounded-md" />
        {!current && <div className="absolute inset-0 grid place-items-center bg-background/75 font-semibold">No current polygons to display</div>}
      </div>
      <div className="flex flex-wrap gap-3">{RAIN_RISKS.slice(1, day >= 4 ? 4 : 5).map(risk =>
        <span key={risk.label}><span className="mr-1 inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: risk.color }} />{risk.label}</span>)}</div>
      <div className="flex flex-wrap gap-4 underline">
        <a href="https://www.wpc.ncep.noaa.gov/qpf/excessive_rainfall_outlook_ero.php">Official WPC outlook</a>
        <Link href="/warnings">Active NWS warnings</Link>
      </div>
    </section>
  )
}
