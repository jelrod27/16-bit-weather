'use client'

import type { ActivePin } from '@/hooks/use-active-pin'
import type { AlertCoverage } from '@/lib/warnings/coverage-status'
import { useSPCOutlook } from './use-spc-outlook'

/** Compact Day 1 view during rollout. A pin must never inherit the national maximum. */
export function useSPCDay1Summary(pin: ActivePin | null, coverage: AlertCoverage): {
  label: string; issued?: string
} {
  const { summary, loading } = useSPCOutlook(1, pin, coverage)
  const category = pin ? summary?.local : summary?.national
  return {
    label: loading ? 'Loading outlook…' : category ?? 'SPC outlook unavailable',
    issued: summary?.forecast.issued,
  }
}
