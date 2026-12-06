import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import { guestManagePath } from '@/lib/alerts/guest-tokens'
import {
  inspectGuestVerificationToken,
  verifyGuestSubscriber,
} from '@/lib/services/guest-alert-subscribers'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import type { NextRequest } from 'next/server'

const bodySchema = z.object({
  token: z.string().trim().min(16).max(400),
})

export async function POST(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(
    request,
    async ({ request: req, rateLimitHeaders }) => {
      const supabase = createServiceRoleSupabaseClient()
      if (!supabase) throw new ApiError(503, 'Alerts are not configured')

      let json: unknown
      try {
        json = await req.json()
      } catch {
        throw new ApiError(400, 'Invalid JSON body')
      }

      const parsed = bodySchema.safeParse(json)
      if (!parsed.success) {
        throw new ApiError(400, 'Valid confirmation token is required')
      }

      const subscriber = await verifyGuestSubscriber(supabase, parsed.data.token)
      if (!subscriber) {
        const inspection = await inspectGuestVerificationToken(supabase, parsed.data.token)
        if (inspection.status === 'expired') {
          throw new ApiError(
            410,
            'This confirmation link has expired. Request a new confirmation from Bitwatch.',
          )
        }
        throw new ApiError(
          409,
          'This confirmation link has already been used, replaced by a newer request, or is invalid.',
        )
      }

      const href = guestManagePath(subscriber.id)
      const managePath = href.includes('?') ? `${href}&verified=1` : `${href}?verified=1`

      return NextResponse.json(
        {
          ok: true,
          locationLabel: subscriber.locationLabel,
          managePath,
        },
        { headers: { 'Cache-Control': 'no-store', ...rateLimitHeaders } },
      )
    },
    { context: 'alerts/guest-verify', errorMessage: 'Could not confirm email', rateLimitBucket: 'account' },
  )
}
