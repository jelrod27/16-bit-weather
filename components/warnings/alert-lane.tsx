'use client'

import { Fragment, memo, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'
import { AlertTiming } from './alert-timing'
import { formatWarningTimeLeft } from '@/lib/warnings/nws-parameters'

export const INITIAL_VISIBLE_ALERTS = 30
const VISIBLE_ALERT_STEP = 30

interface AlertLaneProps {
  title: string
  alerts: NWSAlertDetail[]
  selectedId: string | null
  onSelect: (id: string) => void
  empty: string
  showCount?: boolean
}

function AlertAreas({ description, expanded }: { description: string; expanded: boolean }) {
  // NWS separates areas with semicolons. Preserve commas within place names.
  const areas = description.split(';').map(area => area.trim()).filter(Boolean)
  const compact = !expanded && areas.length > 2
  return (
    <span className="mt-1 block text-[13px] leading-[1.4] text-muted-foreground [overflow-wrap:anywhere]">
      {compact ? (
        <>
          <span className="sr-only">{description}</span>
          <span aria-hidden="true">{areas.slice(0, 2).join('; ')}{' '}
            <span className="whitespace-nowrap font-semibold text-primary">+{areas.length - 2} more</span>
          </span>
        </>
      ) : description}
    </span>
  )
}

export const AlertLane = memo(function AlertLane({
  title,
  alerts,
  selectedId,
  onSelect,
  empty,
  showCount = true,
}: AlertLaneProps) {
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_ALERTS)
  const alertButtonRefs = useRef<Array<HTMLButtonElement | null>>([])
  const pendingFocusIndexRef = useRef<number | null>(null)
  const effectiveLimit = Math.min(alerts.length, Math.max(INITIAL_VISIBLE_ALERTS, visibleLimit))
  const visibleAlerts = alerts.length > effectiveLimit ? alerts.slice(0, effectiveLimit) : alerts
  const remainingCount = alerts.length - visibleAlerts.length

  useEffect(() => {
    const targetIndex = pendingFocusIndexRef.current
    if (targetIndex === null || targetIndex >= visibleAlerts.length) return
    pendingFocusIndexRef.current = null
    alertButtonRefs.current[targetIndex]?.focus()
  }, [visibleAlerts.length])

  const handleShowMore = () => {
    pendingFocusIndexRef.current = visibleAlerts.length
    setVisibleLimit((prev) => prev + VISIBLE_ALERT_STEP)
  }

  return (
    <div className="space-y-2" data-testid={`warning-lane-${title.toLowerCase().replace(/\s+/g, '-')}`}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold font-mono uppercase tracking-wider">{title}</h3>
        {showCount && <span className="text-xs text-muted-foreground font-mono">{alerts.length}</span>}
      </div>
      {alerts.length === 0 ? (
        <p className="border border-border rounded-lg p-4 text-xs font-mono text-muted-foreground">
          {empty}
        </p>
      ) : (
        <>
          {visibleAlerts.map((a, index) => (
            <Fragment key={a.id}>
              <button
                ref={(el) => {
                  alertButtonRefs.current[index] = el
                }}
                type="button"
                onClick={() => onSelect(a.id)}
                className={cn(
                  'w-full text-left rounded-lg border p-3 font-mono text-xs transition-colors',
                  a.id === selectedId
                    ? 'border-amber-500/60 bg-amber-500/10'
                    : 'border-border bg-card/40 hover:bg-card/70',
                )}
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold text-sm">{a.event}</span>
                  <span className="text-muted-foreground shrink-0">
                    {a.expires && 'Expires · ' + formatWarningTimeLeft(a.expires)}
                  </span>
                </div>
                <AlertAreas description={a.areaDesc} expanded={title === 'On you' || a.id === selectedId} />
                {title === 'On you' && <AlertTiming alert={a} compact />}
              </button>
              {title === 'On you' && a.instruction && (
                <details className="text-sm">
                  <summary className="cursor-pointer min-h-11 py-3 font-semibold text-primary">
                    Read official instructions<span className="sr-only"> for {a.event} in {a.areaDesc}</span>
                  </summary>
                  <p className="whitespace-pre-wrap leading-relaxed pb-3">{a.instruction}</p>
                </details>
              )}
            </Fragment>
          ))}
          {remainingCount > 0 ? (
            <button
              type="button"
              onClick={handleShowMore}
              className="w-full rounded-lg border border-border bg-card/30 px-3 py-2 font-mono text-xs text-primary hover:bg-card/60 transition-colors"
            >
              Show more ({remainingCount} remaining)
            </button>
          ) : null}
        </>
      )}
    </div>
  )
})
