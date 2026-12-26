'use client'

import { memo, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'
import { warningDeskScore } from '@/lib/bitwatch/priority'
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
            <button
              ref={(el) => {
                alertButtonRefs.current[index] = el
              }}
              type="button"
              key={a.id}
              onClick={() => onSelect(a.id)}
              className={cn(
                'w-full text-left rounded-lg border p-3 font-mono text-xs transition-colors',
                a.id === selectedId
                  ? 'border-amber-500/60 bg-amber-500/10'
                  : 'border-border bg-card/40 hover:bg-card/70',
              )}
            >
              <div className="flex justify-between gap-2">
                <span className="font-bold text-sm">{a.event}</span>
                <span className="text-muted-foreground shrink-0">
                  {warningDeskScore(a).toFixed(1)} · {formatWarningTimeLeft(a.expires)}
                </span>
              </div>
              <p className="text-muted-foreground truncate mt-1">{a.areaDesc}</p>
            </button>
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
