'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { HomeLink } from '@/components/home-link'
import { Activity, ArrowRight, CheckCircle2, Radar, RefreshCw, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

interface EndpointCheckResult {
  id: 'manifest' | 'metadata' | 'nowcast'
  label: string
  endpoint: string
  ok: boolean
  status: number | null
  detail: string
}

interface ManifestPayload {
  version?: string
  past?: Array<{ time: number; path: string }>
}

interface MetadataPayload {
  coverageRegion?: string
  forecastProvider?: { displayName?: string; modelInitUtc?: string }
  frames?: Array<{ isForecast?: boolean }>
}

interface NowcastPayload {
  currentIntensity?: string
  summary?: string
  slots?: Array<{ offsetMinutes: number }>
}

const STACK_ROUTES = [
  {
    name: 'Manifest',
    endpoint: '/api/radar/manifest',
    role: 'Normalized RainViewer weather-maps.json feed with observed radar timestamps and host metadata.',
  },
  {
    name: 'Metadata',
    endpoint: '/api/radar/metadata',
    role: 'Coordinates RainViewer observed frames, CONUS IEM HRRR forecast frames, and legend config.',
  },
  {
    name: 'Short-Range Nowcast',
    endpoint: '/api/radar/nowcast',
    role: '15-minute Open-Meteo precipitation intensity and kind slots for the radar player timeline.',
  },
  {
    name: 'Observed Tiles',
    endpoint: '/api/radar/tile/v2/radar/...',
    role: 'Server-cached proxy for RainViewer global composite reflectivity tiles.',
  },
  {
    name: 'Future CONUS HRRR Tiles',
    endpoint: '/api/radar/tile/iem/hrrr::...',
    role: 'Server-cached proxy for Iowa Environmental Mesonet NOAA HRRR 15-minute reflectivity tiles.',
  },
] as const

const PROBE_TIMEOUT_MS = 10_000

async function probeEndpoint<T>(
  id: EndpointCheckResult['id'],
  label: string,
  endpoint: string,
  summarize: (data: T) => string,
): Promise<EndpointCheckResult> {
  const controller = new AbortController()
  let timedOut = false
  const timeoutId = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, PROBE_TIMEOUT_MS)

  try {
    const res = await fetch(endpoint, {
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!res.ok) {
      return {
        id,
        label,
        endpoint,
        ok: false,
        status: res.status,
        detail: `HTTP ${res.status} ${res.statusText || 'Error'}`,
      }
    }
    const data = (await res.json()) as T
    return {
      id,
      label,
      endpoint,
      ok: true,
      status: res.status,
      detail: summarize(data),
    }
  } catch (err) {
    const isTimeout = timedOut || (err instanceof Error && err.name === 'AbortError')
    return {
      id,
      label,
      endpoint,
      ok: false,
      status: null,
      detail: isTimeout
        ? `Timed out after ${PROBE_TIMEOUT_MS / 1000}s`
        : err instanceof Error
          ? err.message
          : 'Request failed',
    }
  } finally {
    clearTimeout(timeoutId)
  }
}

export default function RadarDiagnostic() {
  const [renderedAt, setRenderedAt] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [checks, setChecks] = useState<EndpointCheckResult[] | null>(null)
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null)

  useEffect(() => {
    setRenderedAt(new Date().toISOString())
  }, [])

  const runLiveStackCheck = async () => {
    setChecking(true)
    try {
      const results = await Promise.all([
        probeEndpoint<ManifestPayload>(
          'manifest',
          'RainViewer Manifest',
          '/api/radar/manifest',
          (data) => {
            const count = Array.isArray(data.past) ? data.past.length : 0
            const version = data.version ? `v${data.version}` : 'unknown version'
            return `${count} observed frame${count === 1 ? '' : 's'} (${version})`
          },
        ),
        probeEndpoint<MetadataPayload>(
          'metadata',
          'Radar Metadata (CONUS)',
          '/api/radar/metadata?lat=39.83&lon=-98.58',
          (data) => {
            const frames = Array.isArray(data.frames) ? data.frames : []
            const forecastCount = frames.filter((f) => f.isForecast).length
            const observedCount = frames.length - forecastCount
            const hrrrNote = data.forecastProvider?.modelInitUtc
              ? ` · HRRR init ${data.forecastProvider.modelInitUtc}`
              : ''
            return `${frames.length} total frames (${observedCount} observed, ${forecastCount} HRRR future)${hrrrNote}`
          },
        ),
        probeEndpoint<NowcastPayload>(
          'nowcast',
          'Precipitation Nowcast (CONUS)',
          '/api/radar/nowcast?lat=39.83&lon=-98.58',
          (data) => {
            const slotCount = Array.isArray(data.slots) ? data.slots.length : 0
            const summary = data.summary ? ` · ${data.summary}` : ''
            return `${slotCount} 15m slot${slotCount === 1 ? '' : 's'}${summary}`
          },
        ),
      ])
      setChecks(results)
      setLastCheckedAt(new Date().toISOString())
    } finally {
      setChecking(false)
    }
  }

  const stackInfo = {
    architecture: 'radar-v2 (RainViewer observed + IEM NOAA HRRR CONUS future)',
    clientTimestamp: renderedAt ?? 'mounting...',
    shell: 'components/radar-v2/radar-shell.tsx',
    endpoints: {
      manifest: '/api/radar/manifest',
      metadata: '/api/radar/metadata',
      nowcast: '/api/radar/nowcast',
      observedTiles: '/api/radar/tile/v2/radar/...',
      futureHrrrTiles: '/api/radar/tile/iem/hrrr::...',
    },
  }

  return (
    <main className="min-h-screen bg-background text-foreground p-6 md:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <HomeLink />
          <div className="space-y-1">
            <h1 className="font-mono text-2xl md:text-3xl font-bold uppercase tracking-wider text-primary">
              Radar Stack Diagnostic
            </h1>
            <p className="font-mono text-xs text-muted-foreground">
              Internal verification surface for the radar-v2 tile and metadata pipeline.
            </p>
          </div>
          <Link
            href="/radar"
            className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary/20 transition-colors"
          >
            <Radar className="w-4 h-4" aria-hidden="true" />
            <span>Open Live Radar</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </header>

        <section className="rounded-lg border border-border bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-mono text-lg font-bold uppercase tracking-wider flex items-center gap-2">
              <Activity className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>Live Stack Check</span>
            </h2>
            <button
              type="button"
              onClick={runLiveStackCheck}
              disabled={checking}
              className="inline-flex items-center gap-2 rounded-md border border-primary/40 bg-primary px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', checking && 'animate-spin')} aria-hidden="true" />
              <span>{checking ? 'Checking…' : 'Run Live Stack Check'}</span>
            </button>
          </div>

          <p className="font-mono text-xs text-muted-foreground">
            Probes <code className="rounded bg-muted/50 px-1.5 py-0.5">/api/radar/manifest</code>,{' '}
            <code className="rounded bg-muted/50 px-1.5 py-0.5">/api/radar/metadata?lat=39.83&amp;lon=-98.58</code>, and{' '}
            <code className="rounded bg-muted/50 px-1.5 py-0.5">/api/radar/nowcast?lat=39.83&amp;lon=-98.58</code>.
            {lastCheckedAt ? ` Last run: ${lastCheckedAt}` : ''}
          </p>

          {checks && (
            <div className="grid gap-3">
              {checks.map((check) => (
                <div
                  key={check.id}
                  data-testid={`radar-check-${check.id}`}
                  className={cn(
                    'rounded-md border p-4 font-mono text-xs space-y-1.5',
                    check.ok
                      ? 'border-emerald-500/40 bg-emerald-500/5'
                      : 'border-red-500/40 bg-red-500/5',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-foreground">
                      {check.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-4 h-4 text-destructive" aria-hidden="true" />
                      )}
                      <span>{check.label}</span>
                    </div>
                    <span
                      className={cn(
                        'rounded border px-2 py-0.5 text-[11px] font-bold uppercase',
                        check.ok
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-foreground'
                          : 'border-destructive/40 bg-destructive/10 text-destructive',
                      )}
                    >
                      {check.status != null ? `HTTP ${check.status}` : 'ERROR'}
                    </span>
                  </div>
                  <div className="text-muted-foreground break-all">{check.endpoint}</div>
                  <div className="text-foreground">{check.detail}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-border bg-card p-6 space-y-4">
          <h2 className="font-mono text-lg font-bold uppercase tracking-wider">
            Current Radar Stack
          </h2>
          <dl className="divide-y divide-border font-mono text-xs">
            {STACK_ROUTES.map((item) => (
              <div key={item.endpoint} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <dt className="flex flex-wrap items-center gap-2 font-bold text-foreground">
                  <span>{item.name}</span>
                  <code className="rounded bg-muted/50 px-2 py-0.5 text-primary">
                    {item.endpoint}
                  </code>
                </dt>
                <dd className="text-muted-foreground">{item.role}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-lg border border-border bg-card p-6 space-y-3">
          <h2 className="font-mono text-lg font-bold uppercase tracking-wider">
            Runtime Info
          </h2>
          <pre className="rounded-md border border-border bg-muted/30 p-4 font-mono text-xs overflow-auto">
            {JSON.stringify(stackInfo, null, 2)}
          </pre>
        </section>
      </div>
    </main>
  )
}
