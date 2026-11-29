import { NextResponse, type NextRequest } from 'next/server'
import { withApiRoute } from '@/lib/api/with-api-route'
import { verifyCronBearer } from '@/lib/cron/verify-cron-auth'
import { logRouteError } from '@/lib/error-utils'

const CONTEXT = 'cron/newsletter-fallback'
const WORKFLOWS_API = 'https://api.github.com/repos/jelrod27/Weather-application-/actions/workflows'

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async () => {
    const auth = verifyCronBearer(request)
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status })

    const now = new Date()
    const day = now.getUTCDay()
    if (day !== 0 && day !== 3) return NextResponse.json({ skipped: true })

    const token = process.env.NEWSLETTER_DISPATCH_TOKEN
    if (!token) {
      logRouteError(CONTEXT, new Error('NEWSLETTER_DISPATCH_TOKEN is not configured'))
      return NextResponse.json({ error: 'Newsletter dispatch unavailable' }, { status: 503 })
    }

    const cadence = day === 0 ? 'sunday' : 'wednesday'
    const editionDate = now.toISOString().slice(0, 10)
    const response = await fetch(`${WORKFLOWS_API}/newsletter-${cadence}.yml/dispatches`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2026-03-10',
      },
      body: JSON.stringify({ ref: 'main', inputs: { edition_date: editionDate } }),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`GitHub dispatch returned HTTP ${response.status}`)

    const result = await response.json().catch(() => null)
    const runId = result?.workflow_run_id
    if (!Number.isSafeInteger(runId) || runId < 1) throw new Error('GitHub dispatch did not return a run ID')
    return NextResponse.json({ cadence, editionDate, runId }, { status: 202 })
  }, { context: CONTEXT, rateLimit: false, errorStatus: 502, errorMessage: 'Newsletter dispatch failed' })
}
