'use client'

import { useSPCDay1Summary } from '@/hooks/use-spc-day1-summary'
import type { ActivePin } from '@/hooks/use-active-pin'
import type { AlertCoverage } from '@/lib/warnings/coverage-status'

interface DayOneProps {
  pin: ActivePin | null
  coverage: AlertCoverage
}

export default function SPCDay1RiskStrip({ pin, coverage }: DayOneProps) {
  const { label, issued } = useSPCDay1Summary(pin, coverage)
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-card/60 px-4 py-3 text-sm">
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="break-words text-xs text-muted-foreground">SPC Day 1 · {pin?.label || 'National maximum'}</h2>
        <p className="font-bold">{label}</p>
        {issued && <p className="text-xs text-muted-foreground">Issued {new Date(issued).toUTCString()}</p>}
      </div>
      <a className="inline-flex min-h-11 items-center underline" href="/severe#spc-outlook">Open SPC maps</a>
      <a className="inline-flex min-h-11 items-center underline" href="https://www.spc.noaa.gov/products/outlook/day1otlk.html">
        Official SPC outlook
      </a>
    </div>
  )
}
