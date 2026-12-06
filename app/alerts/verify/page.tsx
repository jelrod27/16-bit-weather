import Link from 'next/link'
import PageWrapper from '@/components/page-wrapper'
import { inspectGuestVerificationToken } from '@/lib/services/guest-alert-subscribers'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import AlertVerifyClient from './verify-client'
import type { Metadata } from 'next'
import type { ReactElement } from 'react'

export const metadata: Metadata = {
  title: 'Verify alert email',
  robots: { index: false, follow: false },
}

function renderVerifyMessage(title: string, description: string): ReactElement {
  return (
    <PageWrapper>
      <div className="max-w-lg mx-auto px-4 py-16 font-mono text-center space-y-3">
        <h1 className="text-2xl font-bold uppercase">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        <Link href="/alerts" className="underline text-primary text-sm">
          Back to Bitwatch
        </Link>
      </div>
    </PageWrapper>
  )
}

export default async function AlertVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}): Promise<ReactElement> {
  const { token } = await searchParams
  const supabase = createServiceRoleSupabaseClient()

  if (!token || !supabase) {
    return renderVerifyMessage(
      'Verification failed',
      'This link is missing or alerts are not configured.',
    )
  }

  const inspection = await inspectGuestVerificationToken(supabase, token)
  if (inspection.status === 'expired') {
    return renderVerifyMessage(
      'Confirmation link expired',
      'Confirmation links expire after 24 hours. Request a new confirmation from Bitwatch.',
    )
  }

  if (inspection.status === 'invalid_or_used') {
    return renderVerifyMessage(
      'Link already used or expired',
      'This confirmation link has already been used, replaced by a newer request, or expired. If you already confirmed your email, open the manage link from your inbox or request a new manage link on Bitwatch.',
    )
  }

  return (
    <PageWrapper>
      <AlertVerifyClient token={token} locationLabel={inspection.locationLabel} />
    </PageWrapper>
  )
}
