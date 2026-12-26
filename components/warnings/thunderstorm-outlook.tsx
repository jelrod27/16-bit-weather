'use client'

import { useState } from 'react'
import { ChevronDown, CloudLightning, Map as MapIcon } from 'lucide-react'
import { useSPCOutlook } from '@/hooks/use-spc-outlook'
import type { ActivePin } from '@/hooks/use-active-pin'
import type { SPCOutlookDay } from '@/lib/services/spc-outlook-service'
import type { AlertCoverage } from '@/lib/warnings/coverage-status'

interface OutlookProps {
  pin: ActivePin | null
  coverage: AlertCoverage
}

function outlookClock(timezone?: string): Intl.DateTimeFormat {
  const options = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } as const
  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: timezone || 'UTC' })
  } catch {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' })
  }
}

const action = 'inline-flex min-h-11 items-center gap-2 font-semibold text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function OutlookDay({ day, pin, coverage }: OutlookProps & { day: SPCOutlookDay }) {
  const { summary, loading, retry } = useSPCOutlook(day, pin, coverage)
  const clock = outlookClock(pin?.timezone)
  const time = (value: string) => <time dateTime={value}>{clock.format(new Date(value))}</time>
  return (
    <section aria-label={`Day ${day}`} className="flex min-w-0 flex-col gap-3 p-4 md:p-5">
      <h3 className="font-bold text-lg">Day {day}</h3>
      <div role="status" className="space-y-2 text-sm">
        {summary ? (
          <dl className="space-y-2">
            {summary.local && <div>
              <dt className="text-xs text-muted-foreground">At your pin</dt>
              <dd className="font-bold text-base">{summary.local}</dd>
            </div>}
            <div>
              <dt className="text-xs text-muted-foreground">National maximum</dt>
              <dd className="font-semibold">{summary.national}</dd>
            </div>
          </dl>
        ) : loading ? 'Checking outlook…' : 'Outlook unavailable'}
      </div>
      {summary && (
        <div className="space-y-1 text-xs leading-5 tabular-nums">
          <p>Valid {time(summary.forecast.valid)}<br />to {time(summary.forecast.expires)}</p>
          <p className="text-muted-foreground">Issued {time(summary.forecast.issued)}</p>
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4">
        {summary ? (
          <a className={action} href={`/severe?spcDay=${day}#spc-outlook`} aria-label={`Day ${day} map`}>
            <MapIcon size={16} aria-hidden />View map
          </a>
        ) : !loading && <button type="button" className={action} onClick={retry}>Retry Day {day}</button>}
        <a className={action} href={`https://www.spc.noaa.gov/products/outlook/day${day}otlk.html`}
          aria-label={`Official SPC Day ${day} outlook`}>Official outlook</a>
      </div>
    </section>
  )
}

export default function ThunderstormOutlook({ pin, coverage }: OutlookProps) {
  const [open, setOpen] = useState(false)
  return (
    <section aria-labelledby="thunderstorm-outlook" className="rounded-xl border border-border bg-card">
      <h2 id="thunderstorm-outlook">
        <button type="button" aria-expanded={open} aria-controls="spc-days" onClick={() => setOpen(!open)}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 md:px-6">
          <CloudLightning aria-hidden className="shrink-0 text-primary" />
          <span className="flex flex-1 flex-wrap items-baseline gap-x-3">
            <span className="text-lg font-bold">Thunderstorm outlook</span>
            <span className="text-sm text-muted-foreground">Days 1–3</span>
          </span>
          <ChevronDown aria-hidden className={open ? 'rotate-180 shrink-0' : 'shrink-0'} />
        </button>
      </h2>
      <div id="spc-days" hidden={!open}>
        <p className="px-4 pb-4 text-sm md:px-6">Storm Prediction Center forecast for the contiguous US. Check current warnings above.
          {pin ? <span className="block mt-1 font-semibold break-words">Your pin · {pin.label}</span>
            : ' Set a pin to compare your location.'}</p>
        <div className="grid border-t border-border divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0">
          {open && ([1, 2, 3] as const).map(day => <OutlookDay key={day} day={day} pin={pin} coverage={coverage} />)}
        </div>
      </div>
    </section>
  )
}
