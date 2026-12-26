import type { NWSAlert } from '@/lib/services/nws-alerts-service'

/** Only a valid feed can establish that no events match a panel's filter. */
export function readAlertFeed(data: { alerts?: unknown; error?: unknown } | null): NWSAlert[] | null {
  if (data?.error || !Array.isArray(data?.alerts)) return null
  for (const alert of data.alerts) {
    if (
      typeof alert?.event !== 'string' || !alert.event.trim() ||
      typeof alert.severity !== 'string' || !alert.severity.trim() ||
      typeof alert.id !== 'string' || !alert.id.trim() ||
      typeof alert.areaDesc !== 'string' ||
      typeof (alert.headline ?? '') !== 'string' ||
      typeof (alert.expires ?? '') !== 'string'
    ) {
      return null
    }
  }
  return data.alerts
}
