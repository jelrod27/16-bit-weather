'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { PushOptIn } from '@/components/alerts/push-opt-in'

type Prefs = {
  locationLabel: string
  enabled: boolean
  verified?: boolean
  notifyTornado: boolean
  notifySevereThunderstorm: boolean
  notifyFlashFlood: boolean
  notifyUpgrades: boolean
}

export default function AlertManageClient() {
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const verified = searchParams.get('verified') === '1'
  const [status, setStatus] = useState<string | null>(
    verified ? 'Email confirmed. Enable browser alerts below if you want push on this device.' : null,
  )
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [prefs, setPrefs] = useState<Prefs | null>(null)

  const loadSubscriber = useCallback(
    async (isCancelled?: () => boolean): Promise<void> => {
      if (!token) return
      setRefreshing(true)
      try {
        const res = await fetch(`/api/alerts/guest-manage?token=${encodeURIComponent(token)}`)
        const data = (await res.json()) as { error?: string; subscriber?: Prefs }
        if (!res.ok) throw new Error(data.error ?? 'Could not load pin')
        if (!isCancelled?.() && data.subscriber) {
          setPrefs(data.subscriber)
          if (data.subscriber.verified === false) {
            setStatus(null)
          }
        }
      } catch (error: unknown) {
        if (!isCancelled?.()) {
          setStatus(error instanceof Error ? error.message : 'Could not load pin')
        }
      } finally {
        if (!isCancelled?.()) {
          setRefreshing(false)
        }
      }
    },
    [token],
  )

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void loadSubscriber(() => cancelled)
    return () => {
      cancelled = true
    }
  }, [token, loadSubscriber])

  useEffect(() => {
    if (!token || prefs?.verified !== false) return
    let cancelled = false
    const recheck = (): void => {
      if (document.visibilityState === 'hidden') return
      void loadSubscriber(() => cancelled)
    }
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      cancelled = true
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [token, prefs?.verified, loadSubscriber])

  async function act(
    action: 'pause' | 'resume' | 'delete' | 'prefs',
    nextPrefs?: Omit<Prefs, 'locationLabel' | 'enabled'>,
  ) {
    if (!token) return
    setBusy(true)
    try {
      const res = await fetch('/api/alerts/guest-manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action, ...nextPrefs }),
      })
      const data = (await res.json()) as { error?: string; status?: string }
      if (!res.ok) throw new Error(data.error ?? 'Update failed')
      if (action === 'delete') {
        setPrefs(null)
        setStatus('Pin deleted. You will no longer receive Bitwatch alerts for this pin.')
      } else {
        setStatus(data.status ?? 'updated')
      }
      if (action === 'prefs' && nextPrefs) {
        setPrefs((current) => (current ? { ...current, ...nextPrefs } : current))
      }
      if (action === 'pause') setPrefs((current) => (current ? { ...current, enabled: false } : current))
      if (action === 'resume') setPrefs((current) => (current ? { ...current, enabled: true } : current))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Update failed')
    } finally {
      setBusy(false)
    }
  }

  if (!token) {
    return (
      <p className="text-sm text-muted-foreground">
        Missing manage token.{' '}
        <Link href="/alerts" className="underline text-primary">
          Bitwatch signup
        </Link>
      </p>
    )
  }

  return (
    <div className="space-y-4 font-mono text-sm">
      <p className="text-muted-foreground">
        Bitwatch covers Tornado, Flash Flood, and Severe Thunderstorm warnings on your pin, plus
        optional upgrades. When a warning ends or no longer covers the pin, that is not an all-clear.
      </p>
      {prefs ? (
        <p className="text-xs text-muted-foreground">
          Pin: {prefs.locationLabel} · {prefs.enabled ? 'active' : 'paused'}
        </p>
      ) : null}
      <fieldset className="space-y-1 text-xs">
        <legend className="uppercase text-muted-foreground mb-1">Hazards</legend>
        {(
          [
            ['notifyTornado', 'Tornado Warning'],
            ['notifySevereThunderstorm', 'Severe Thunderstorm Warning'],
            ['notifyFlashFlood', 'Flash Flood Warning'],
            ['notifyUpgrades', 'Upgrade follow-ups'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={!prefs || busy}
              checked={prefs?.[key] ?? true}
              onChange={(event) => {
                if (!prefs) return
                const next = { ...prefs, [key]: event.target.checked }
                void act('prefs', {
                  notifyTornado: next.notifyTornado,
                  notifySevereThunderstorm: next.notifySevereThunderstorm,
                  notifyFlashFlood: next.notifyFlashFlood,
                  notifyUpgrades: next.notifyUpgrades,
                })
              }}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={!prefs || busy} onClick={() => void act('pause')}>
          Pause
        </Button>
        <Button type="button" size="sm" variant="secondary" disabled={!prefs || busy} onClick={() => void act('resume')}>
          Resume
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!prefs || busy} onClick={() => void act('delete')}>
          Delete pin
        </Button>
      </div>
      {status ? <p className="text-xs text-muted-foreground">{status}</p> : null}
      {prefs && prefs.verified === false ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Confirm your email link first to enable browser alerts for this pin.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={refreshing || busy}
            onClick={() => void loadSubscriber()}
          >
            {refreshing ? 'Checking…' : 'Check confirmation status'}
          </Button>
        </div>
      ) : prefs ? (
        <PushOptIn guestToken={token} />
      ) : null}
      <Link href="/alerts" className="underline text-primary text-xs">
        Back to Bitwatch
      </Link>
    </div>
  )
}
