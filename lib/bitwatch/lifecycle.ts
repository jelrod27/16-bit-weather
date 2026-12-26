import { isTerminalVtecAction, provisionalWarningEventId, type ParsedVtec } from '@/lib/bitwatch/vtec'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

export type WarningEventStatus = 'active' | 'ended'

// Preserve the original JSONB shape for single-area rows and older readers.
export type WarningDisplay = NWSAlertDetail & { additionalSegments?: NWSAlertDetail[] }

export function displaySegments(display: WarningDisplay): NWSAlertDetail[] {
  const { additionalSegments = [], ...primary } = display
  return [primary, ...additionalSegments]
}

export type WarningEventRecord = {
  id: string
  status: WarningEventStatus
  nwsId: string
  event: string
  display: WarningDisplay
  /** Terminal actions in this ingest window, including those followed by another area's CON. */
  terminalActions?: NWSAlertDetail[]
  endedReason: string | null
}

export type SourceMessageInput = {
  nwsId: string
  sent: string
  capMessageType: string
  vtecs: ParsedVtec[]
  display: NWSAlertDetail
}

export function applySourceMessage(
  events: Map<string, WarningEventRecord>,
  message: SourceMessageInput,
): Map<string, WarningEventRecord> {
  const next = new Map(events)
  const vtecs = message.vtecs
  if (vtecs.length === 0) {
    applyProvisional(next, message)
    return next
  }
  for (const vtec of vtecs) {
    applyVtec(next, message, vtec)
  }
  return next
}

function applyProvisional(events: Map<string, WarningEventRecord>, message: SourceMessageInput): void {
  const id = provisionalWarningEventId(message.nwsId)
  const cap = message.capMessageType.trim().toLowerCase()
  if (cap === 'cancel') {
    const existing = events.get(id)
    events.set(id, {
      id,
      status: 'ended',
      nwsId: message.nwsId,
      event: message.display.event,
      display: { ...message.display, warningEventId: id },
      endedReason: existing?.endedReason ?? 'cancelled',
    })
    return
  }
  events.set(id, {
    id,
    status: 'active',
    nwsId: message.nwsId,
    event: message.display.event,
    display: { ...message.display, warningEventId: id },
    endedReason: null,
  })
}

function resolveVtecEventId(
  events: Map<string, WarningEventRecord>,
  vtec: ParsedVtec,
): string {
  if (!vtec.startRaw.startsWith('000000')) return vtec.eventId
  const series = `${vtec.office}.${vtec.phenomenon}.${vtec.significance}.${vtec.etn}.`
  const matches = [...events.keys()].filter((id) => id.startsWith(series))
  if (matches.length === 0) return vtec.eventId
  const active = matches.find((id) => events.get(id)?.status === 'active')
  return active ?? matches[matches.length - 1] ?? vtec.eventId
}

function applyVtec(
  events: Map<string, WarningEventRecord>,
  message: SourceMessageInput,
  vtec: ParsedVtec,
): void {
  const id = resolveVtecEventId(events, vtec)
  const display: NWSAlertDetail = {
    ...message.display,
    warningEventId: id,
    vtecAction: vtec.action,
  }
  const terminalActions = events.get(id)?.terminalActions
  if (isTerminalVtecAction(vtec.action) || message.capMessageType.toLowerCase() === 'cancel') {
    events.set(id, {
      id,
      status: 'ended',
      nwsId: message.nwsId,
      event: message.display.event,
      display,
      terminalActions: [...(terminalActions ?? []), display],
      endedReason:
        vtec.action === 'UPG' ? 'upgraded' : vtec.action === 'EXP' ? 'expired' : 'cancelled',
    })
    return
  }
  events.set(id, {
    id,
    status: 'active',
    nwsId: message.nwsId,
    event: message.display.event,
    display,
    terminalActions,
    endedReason: null,
  })
}

export function activeWarningDetails(events: Map<string, WarningEventRecord>): NWSAlertDetail[] {
  return [...events.values()]
    .filter((event) => event.status === 'active')
    .flatMap((event) => displaySegments(event.display))
}
