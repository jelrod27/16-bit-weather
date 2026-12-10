/**
 * Observing Session Export & Storage Validation Utilities
 *
 * - RFC 5545 `.ics` calendar generator with strict CRLF/control-character sanitization,
 *   safe UID normalization, finite-timestamp guards, and 75-octet line folding
 * - Strict runtime validation for `localStorage`-persisted observing plans
 * - Chronological plain-text observing plan formatter & safe file download helper
 */

import { formatObservingTime } from '@/lib/stargazer/context';

export type ObservingSessionItemKind =
  | 'star'
  | 'planet'
  | 'moon'
  | 'dso'
  | 'radiant'
  | 'satellite';

export interface ObservingSessionItem {
  id: string;
  kind: ObservingSessionItemKind;
  name: string;
  subtitle: string;
  /** Target optimal time or satellite rise time (UTC ms) */
  scheduledMs: number;
  /** Optional end time (e.g. satellite set time) */
  endMs?: number;
  notes?: string;
  completed: boolean;
}

export const MAX_SESSION_ITEMS = 100;

const VALID_KINDS = new Set<ObservingSessionItemKind>([
  'star',
  'planet',
  'moon',
  'dso',
  'radiant',
  'satellite',
]);

function stripControlChars(value: string): string {
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
}

function isValidDateMs(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isFinite(new Date(value).getTime());
}

/**
 * Strictly validate deserialized `localStorage` session entries to prevent crashes
 * or corrupted exports from malformed/tampered browser storage.
 */
export function parseStoredSessionItems(raw: unknown): ObservingSessionItem[] {
  if (!Array.isArray(raw)) return [];
  const valid: ObservingSessionItem[] = [];
  const seen = new Set<string>();

  for (const entry of raw) {
    if (valid.length >= MAX_SESSION_ITEMS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;

    if (typeof obj.id !== 'string') continue;
    const cleanId = stripControlChars(obj.id).trim().slice(0, 128);
    if (!cleanId || seen.has(cleanId)) continue;
    if (typeof obj.kind !== 'string' || !VALID_KINDS.has(obj.kind as ObservingSessionItemKind)) continue;
    if (typeof obj.name !== 'string') continue;
    const cleanName = stripControlChars(obj.name).trim().slice(0, 160);
    if (!cleanName) continue;
    if (typeof obj.subtitle !== 'string') continue;
    if (!isValidDateMs(obj.scheduledMs)) continue;
    if (typeof obj.completed !== 'boolean') continue;
    if (obj.endMs !== undefined && !isValidDateMs(obj.endMs)) continue;
    if (obj.notes !== undefined && typeof obj.notes !== 'string') continue;

    seen.add(cleanId);
    valid.push({
      id: cleanId,
      kind: obj.kind as ObservingSessionItemKind,
      name: cleanName,
      subtitle: stripControlChars(obj.subtitle).slice(0, 240),
      scheduledMs: obj.scheduledMs,
      ...(obj.endMs !== undefined ? { endMs: obj.endMs } : {}),
      ...(obj.notes !== undefined ? { notes: stripControlChars(obj.notes).slice(0, 300) } : {}),
      completed: obj.completed,
    });
  }

  return valid;
}

function toIcsUtcStamp(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  if (!Number.isFinite(date.getTime())) return null;
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Escape RFC 5545 TEXT values and neutralize bare `\r`, `\n`, Unicode line separators,
 * and ASCII control characters to prevent iCalendar property/component injection.
 */
export function escapeIcsText(value: string): string {
  return stripControlChars(value)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n|\u2028|\u2029/g, '\\n');
}

function sanitizeIcsUid(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 128);
  return clean || 'observing-event';
}

function utf8CharBytes(ch: string): number {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/**
 * Fold an iCalendar content line to at most 75 UTF-8 octets per RFC 5545 §3.1.
 */
function foldIcsLine(line: string): string {
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = utf8CharBytes(ch);
    if (currentBytes + chBytes > 75 && current.length > 0) {
      chunks.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks.join('\r\n');
}

/**
 * Generate a valid RFC 5545 `.ics` calendar string for one or more observing events.
 * Skips any events with non-finite timestamps rather than throwing.
 */
export function buildObservingIcs(
  events: ReadonlyArray<{
    uid: string;
    title: string;
    startMs: number;
    endMs: number;
    locationLabel?: string;
    description: string;
  }>,
  nowMs: number = Date.now(),
): string {
  const dtstamp = toIcsUtcStamp(nowMs) ?? toIcsUtcStamp(Date.now()) ?? '19700101T000000Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//16-Bit Weather//Stargazer Sky Dome//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const event of events) {
    const dtStart = toIcsUtcStamp(event.startMs);
    const safeEndMs = Number.isFinite(event.endMs)
      ? Math.max(event.startMs + 60_000, event.endMs)
      : event.startMs + 60_000;
    const dtEnd = toIcsUtcStamp(safeEndMs);
    if (!dtStart || !dtEnd) continue;

    lines.push(
      'BEGIN:VEVENT',
      foldIcsLine(`UID:${sanitizeIcsUid(event.uid)}@16bitweather.co`),
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      foldIcsLine(`SUMMARY:${escapeIcsText(event.title)}`),
      foldIcsLine(`DESCRIPTION:${escapeIcsText(event.description)}`),
    );
    if (event.locationLabel && event.locationLabel.trim()) {
      lines.push(foldIcsLine(`LOCATION:${escapeIcsText(event.locationLabel)}`));
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Format the user's pinned Observing Session List as a crisp, field-ready text checklist.
 */
export function formatObservingPlanText(
  items: ReadonlyArray<ObservingSessionItem>,
  locationLabel: string,
  timeZone?: string,
): string {
  const ordered = [...items].sort((a, b) => a.scheduledMs - b.scheduledMs);
  const cleanLoc = stripControlChars(locationLabel).replace(/[\r\n]+/g, ' ').trim();
  const header = `16-Bit Weather — Tonight's Observing Plan (${cleanLoc})`;
  const divider = '='.repeat(header.length);
  const rows = ordered.map((item, idx) => {
    const box = item.completed ? '[x]' : '[ ]';
    const time = formatObservingTime(item.scheduledMs, timeZone);
    const note = item.notes ? ` — ${item.notes}` : '';
    return `${idx + 1}. ${box} ${item.name} (${item.subtitle}) @ ${time}${note}`;
  });
  return [header, divider, ...rows].join('\n');
}

/**
 * Sanitize a download filename against path separators, leading dots, and control chars.
 */
export function sanitizeDownloadFilename(filename: string, fallback = 'observing-plan.txt'): string {
  const base = stripControlChars(filename).split(/[/\\]/).pop() ?? '';
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^[.-]+/, '')
    .replace(/-+/g, '-')
    .slice(0, 120);
  return cleaned || fallback;
}

/**
 * Trigger a client-side file download safely.
 */
export function triggerTextDownload(
  filename: string,
  content: string,
  mimeType = 'text/calendar;charset=utf-8',
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = sanitizeDownloadFilename(filename);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
