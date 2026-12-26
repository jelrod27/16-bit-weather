'use client'

import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { useRemoteData } from '@/hooks/useRemoteData'
import { INTERVAL, PRODUCT_TYPES } from '@/lib/warnings/activity'
import type { ActivityHistory, ActivitySnapshot } from '@/lib/warnings/activity'

const dayTime = (at: number) => new Date(at).toISOString().slice(5, 16).replace('T', ' ')
const names = { warning: 'Warnings', watch: 'Watches', advisory: 'Advisories', other: 'Other' }
const historyUrl = '/api/weather/alerts/history'

function History() {
  const { data, error, isLoading } = useRemoteData<{ history: ActivityHistory | null }>({
    key: historyUrl, refreshMs: INTERVAL, pollAfterLoad: true, keepPreviousData: true,
    fetcher: async signal => {
      const res = await fetchWithTimeout(historyUrl, { signal, timeoutMs: 10_000, maxRetries: 0 })
      if (!res.ok) throw new Error('History unavailable')
      return res.json()
    },
  })
  const h = data?.history
  if (!h || error || Date.now() - h.end > 2 * INTERVAL) {
    return <p className="text-sm text-muted-foreground">{error ? 'Warning history unavailable.' :
      isLoading ? 'Checking warning history…' : 'Waiting for verified five-minute samples.'}</p>
  }
  const { trace, halfHour, hour, changes, high, end } = h
  const last = trace.at(-1)!.value!
  const delta = hour === null ? null : last - hour
  const max = Math.max(1, ...trace.map(p => p.value ?? 0))
  const gaps = trace.some(p => p.value === null)
  return <div className="space-y-3 text-sm tabular-nums">
    <div className="flex flex-wrap justify-between items-center gap-2">
      <h3 className="font-semibold">Warning history</h3>
      <span className="text-xs text-muted-foreground">{dayTime(trace[0].at)} – {dayTime(end)} UTC{high ? ' · 24 hours' : ' · Partial history'}</span>
    </div>
    {trace.length > 1 && <svg className="w-full h-24 text-primary" viewBox="0 0 580 100" preserveAspectRatio="none" aria-hidden="true">
      {[1, 33, 66, 99].map(y => <path key={y} d={'M0 ' + y + ' H580'} stroke="currentColor" strokeOpacity=".18" />)}
      {trace.map(({ at, value }, i) => {
        if (value === null) return null
        const unit = 580 / trace.length
        const height = Math.max(1, value / max * 96)
        return <rect key={at} x={unit * i} y={99 - height} width={unit * .86} height={height} fill="currentColor" />
      })}
    </svg>}
    <p>{last} in the latest sample{halfHour !== null && ' · ' + halfHour + ' half an hour earlier'}</p>
    {delta !== null && <p className="flex items-center gap-1 font-semibold">
      {delta > 0 ? <ArrowUpRight size={16} aria-hidden /> : delta < 0 ? <ArrowDownRight size={16} aria-hidden /> : null}
      {delta > 0 ? '+' + delta : delta} over one hour ({hour} → {last})
    </p>}
    {changes && <p>{changes.first} first seen · {changes.dropped} dropped from the list · {changes.changed} changed</p>}
    {high && <p>24-hour high of {high.value} at {dayTime(high.at)} UTC</p>}
    {gaps && <p>Gaps indicate missing samples. Comparisons require uninterrupted coverage.</p>}
    <details>
      <summary className="cursor-pointer text-primary py-3">View five-minute readings</summary>
      <p>UTC bucket starts. Changes reflect the observed list. An event can change more than once or reappear. A missing event does not confirm cancellation.</p>
      <div className="max-h-52 overflow-y-auto" tabIndex={0} role="region" aria-label="Five-minute warning counts">
        <table className="w-full text-left">
          <thead><tr><th>Time (UTC)</th><th>Warnings</th></tr></thead>
          <tbody>{[...trace].reverse().map(p => <tr key={p.at}>
            <td>{new Date(p.at).toISOString().slice(0, 16).replace('T', ' ')}</td><td>{p.value ?? 'Missing'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </div>
}

interface PanelProps {
  activity?: ActivitySnapshot
  history: boolean
  loading: boolean
  status: 'current' | 'delayed' | 'unavailable'
  browse: (key: string) => void
}

export function ActivityPanel({ activity, loading, status, browse, history }: PanelProps) {
  const verified = status === 'current' && activity
  return <section id="us-activity" aria-labelledby="activity-title" tabIndex={-1}
    className="scroll-mt-24 rounded-xl border border-border bg-card overflow-hidden">
    <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-4 sm:px-6 border-b border-border">
      <h2 className="text-xl font-bold" id="activity-title">US alert activity</h2>
      {activity?.sourceAt && <span className="text-xs text-muted-foreground">NWS · {new Date(activity.sourceAt).toUTCString().replace('GMT','UTC')}</span>}
    </div>
    {verified ? <div className={history ? 'grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border' : undefined}>
      <div className="p-4 sm:px-6">
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4">
          {PRODUCT_TYPES.map(key => <div key={key} className="flex flex-col-reverse">
            <dt className="text-sm text-muted-foreground">{names[key]}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{activity.counts[key]}</dd>
          </div>)}
        </dl>
        {activity.drivers.map(d => <button key={d.key} type="button" onClick={() => browse(d.key)}
          className="flex w-full gap-4 border-t border-border py-3 text-left items-center justify-between hover:text-primary">
          <span className="min-w-0"><strong>{d.label}</strong>
            <span className="block text-sm text-muted-foreground line-clamp-2">{d.detail}</span></span>
          <ChevronRight size={18} className="shrink-0" aria-hidden />
        </button>)}
        {activity.marine > 0 && <button type="button" onClick={() => browse('marine')}
          className="text-primary underline min-h-11 text-sm">Marine alerts ({activity.marine})</button>}
        {activity.segments === 0 && <p>No active NWS products returned at this check.</p>}
        {activity.unresolved > 0 && <p className="text-xs text-muted-foreground">{activity.unresolved} messages without verified event IDs appear separately in the list and are excluded from totals.</p>}
        {activity.missingZones > 0 && <p className="text-xs text-muted-foreground">Geographic counts include verified zones only.</p>}
      </div>
      {history && <div className="p-4 sm:px-6"><History /></div>}
    </div> : <p className="p-4 text-sm text-muted-foreground">{loading ? 'Checking national activity…' :
      status === 'delayed' ? 'National data is delayed. Comparisons are paused.' :
      'Verified national totals and history are unavailable. Check individual messages below.'}</p>}
    <details className="px-4 sm:px-6 border-t border-border text-sm">
      <summary className="min-h-11 py-3 cursor-pointer text-primary">How we count alerts</summary>
      <p className="pb-4 max-w-prose">Each identified <a href="https://www.weather.gov/documentation/services-web-alerts" className="underline">NWS</a> event counts once across its areas.
        The first link highlights a priority event. A second shows a different widespread hazard when available.
        Marine zones are separate from land areas. These counts measure issued products across the US and its waters.
        Check your pin for local coverage. History samples warnings only and can lag the latest count.</p>
    </details>
  </section>
}
