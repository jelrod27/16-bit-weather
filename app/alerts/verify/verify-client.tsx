'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import type { ReactElement } from 'react'

export interface AlertVerifyClientProps {
  token: string
  locationLabel: string
}

type VerifyState =
  | { status: 'ready' }
  | { status: 'submitting' }
  | { status: 'confirmed'; locationLabel: string; managePath: string }
  | { status: 'error'; message: string; retryable: boolean }

function isTerminalVerifyStatus(status: number): boolean {
  return status === 400 || status === 404 || status === 409 || status === 410
}

export default function AlertVerifyClient({
  token,
  locationLabel,
}: AlertVerifyClientProps): ReactElement {
  const router = useRouter()
  const [state, setState] = useState<VerifyState>({ status: 'ready' })

  async function confirm(): Promise<void> {
    setState({ status: 'submitting' })
    try {
      const res = await fetch('/api/alerts/guest-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        error?: string
        locationLabel?: string
        managePath?: string
      }
      if (!res.ok || !data.managePath) {
        setState({
          status: 'error',
          message: data.error ?? 'Could not confirm this email address.',
          retryable: !isTerminalVerifyStatus(res.status),
        })
        return
      }
      setState({
        status: 'confirmed',
        locationLabel: data.locationLabel ?? locationLabel,
        managePath: data.managePath,
      })
      router.replace(data.managePath)
    } catch (error) {
      setState({
        status: 'error',
        message: error instanceof Error ? error.message : 'Could not confirm this email address.',
        retryable: true,
      })
    }
  }

  if (state.status === 'confirmed') {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 font-mono text-center space-y-4">
        <h1 className="text-2xl font-bold uppercase">Email confirmed</h1>
        <p className="text-sm text-muted-foreground">
          Bitwatch email alerts are now active for {state.locationLabel}. Redirecting to your
          manage link…
        </p>
        <Link href={state.managePath} className="inline-block underline text-primary text-sm">
          Open manage link
        </Link>
      </div>
    )
  }

  const showConfirmButton = state.status !== 'error' || state.retryable

  return (
    <div className="max-w-lg mx-auto px-4 py-16 font-mono text-center space-y-4">
      <h1 className="text-2xl font-bold uppercase">Confirm Bitwatch alerts</h1>
      <p className="text-sm text-muted-foreground">
        Confirm email alerts for <strong className="text-foreground">{locationLabel}</strong>. You
        will receive Tornado, Flash Flood, and Severe Thunderstorm warnings covering this pin, plus
        optional upgrades. When a warning ends, that is not an all-clear.
      </p>
      {state.status === 'error' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {state.message}
        </p>
      ) : null}
      <div className="space-y-3">
        {showConfirmButton ? (
          <Button
            type="button"
            className="font-mono"
            disabled={state.status === 'submitting'}
            onClick={() => void confirm()}
          >
            {state.status === 'submitting'
              ? 'Confirming…'
              : state.status === 'error'
                ? 'Try confirming again'
                : 'Confirm email alerts'}
          </Button>
        ) : null}
        <div>
          <Link href="/alerts" className="underline text-primary text-xs">
            Back to Bitwatch
          </Link>
        </div>
      </div>
    </div>
  )
}
