import { timingSafeEqual } from 'node:crypto'
import type { NextRequest } from 'next/server'

const WEBHOOK_SECRET_HEADER = 'x-webhook-secret'

interface SupabaseProfileWebhookPayload {
  type: string
  table: string
  schema: string
  record: {
    id: string
    email: string
    username?: string | null
    full_name?: string | null
    created_at: string
  } | null
}

interface NewRegistrationFromWebhook {
  userId: string
  email: string
  username: string | null
  fullName: string | null
  createdAt: string
}

type ProfileWebhookParseResult =
  | { status: 'skip' }
  | { status: 'invalid'; message: string }
  | { status: 'ok'; registration: NewRegistrationFromWebhook }

export function verifyWebhookSecret(request: NextRequest, expectedSecret: string): boolean {
  const provided = request.headers.get(WEBHOOK_SECRET_HEADER) ?? ''
  const a = Buffer.from(provided)
  const b = Buffer.from(expectedSecret)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function parseProfileInsertPayload(body: unknown): ProfileWebhookParseResult {
  if (body == null || typeof body !== 'object') {
    return { status: 'invalid', message: 'Webhook body must be a JSON object' }
  }

  const payload = body as SupabaseProfileWebhookPayload

  if (payload.type !== 'INSERT' || payload.table !== 'profiles') {
    return { status: 'skip' }
  }

  const record = payload.record
  if (!record?.id || !record.email || !record.created_at) {
    return {
      status: 'invalid',
      message: 'profiles INSERT payload missing required record.id, record.email, or record.created_at',
    }
  }

  return {
    status: 'ok',
    registration: {
      userId: record.id,
      email: record.email,
      username: record.username ?? null,
      fullName: record.full_name ?? null,
      createdAt: record.created_at,
    },
  }
}
