import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

// Keep the offset supplied by the issuing office. The visitor may be elsewhere.
export function sourceTime(iso?: string): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return ''
  const parts = iso.match(/^\d{4}-(\d\d)-(\d\d)T(\d\d):(\d\d).*?(Z|[+-]\d\d:\d\d)$/)
  if (!parts) return new Date(iso).toUTCString()
  const [, month, day, hour, minute, zone] = parts
  const monthName = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month) - 1]
  return monthName + ' ' + Number(day) + ', ' + (Number(hour) % 12 || 12) + ':' + minute +
    (Number(hour) >= 12 ? ' pm' : ' am') + ' UTC' + (zone === 'Z' ? '' : zone)
}

export function AlertTiming({ alert, compact }: { alert: NWSAlertDetail; compact?: boolean }) {
  const fields = [
    ['Expected onset', alert.onset], ['Expected end', alert.ends],
    ['Message expires', alert.expires], ['Issued', alert.sent],
    ['Effective', alert.effective !== alert.sent ? alert.effective : undefined],
  ]
  return <div className="text-xs leading-relaxed text-muted-foreground">
    {alert.senderName && <p className="text-foreground font-medium">{alert.senderName}</p>}
    {fields.slice(0, compact ? 3 : fields.length).map(([label, value]) =>
      sourceTime(value) && <p key={label}>{label} <time dateTime={value}>{sourceTime(value)}</time></p>)}
  </div>
}
