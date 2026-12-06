'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth'
import type { ReactElement } from 'react'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i)
  return output
}

function sameApplicationServerKey(
  existing: ArrayBuffer | null | undefined,
  expected: Uint8Array,
): boolean {
  if (!existing) return false
  const current = new Uint8Array(existing)
  if (current.length !== expected.length) return false
  for (let i = 0; i < current.length; i += 1) {
    if (current[i] !== expected[i]) return false
  }
  return true
}

async function readExistingSubscription(): Promise<PushSubscription | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return null
  }
  const getRegistration = navigator.serviceWorker.getRegistration?.bind(navigator.serviceWorker)
  const registration = getRegistration
    ? (await getRegistration('/sw.js')) ?? (await getRegistration())
    : null
  if (!registration?.pushManager) return null
  return registration.pushManager.getSubscription()
}

export interface PushOptInProps {
  guestToken?: string
}

export function PushOptIn({ guestToken }: PushOptInProps): ReactElement | null {
  const { user } = useAuth()
  const ownerKey = guestToken ? `guest:${guestToken}` : user ? `user:${user.id}` : null
  const ownerKeyRef = useRef<string | null>(ownerKey)
  ownerKeyRef.current = ownerKey

  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [hasBrowserSubscription, setHasBrowserSubscription] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setEnabled(false)
    setMessage(null)
    setBusy(false)
    if (!ownerKey) {
      setHasBrowserSubscription(false)
      return
    }
    let cancelled = false
    void readExistingSubscription()
      .then((subscription) => {
        if (!cancelled) setHasBrowserSubscription(Boolean(subscription))
      })
      .catch(() => {
        if (!cancelled) setHasBrowserSubscription(false)
      })
    return () => {
      cancelled = true
    }
  }, [ownerKey])

  useEffect(() => {
    let cancelled = false
    fetch('/api/push/vapid-public')
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as { publicKey?: string }
        if (!cancelled && data.publicKey) setPublicKey(data.publicKey)
      })
      .catch(() => {
        // push is optional
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!publicKey) return null
  if (!guestToken && !user) {
    return (
      <div className="rounded-lg border border-border bg-card/50 p-4 font-mono text-sm space-y-2">
        <h3 className="font-bold uppercase tracking-wider text-base">Browser alerts</h3>
        <p className="text-xs text-muted-foreground">
          Sign in or confirm an email pin first. We never ask for notification permission on page load.
        </p>
      </div>
    )
  }

  async function enable(): Promise<void> {
    if (!publicKey) return
    const startOwnerKey = ownerKeyRef.current
    setBusy(true)
    setMessage(null)
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('This browser does not support web push')
      }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        throw new Error('Notification permission was not granted')
      }
      const registration = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      const applicationServerKey = urlBase64ToUint8Array(publicKey)
      let subscription = await registration.pushManager.getSubscription()
      if (subscription && !sameApplicationServerKey(subscription.options?.applicationServerKey, applicationServerKey)) {
        await subscription.unsubscribe()
        subscription = null
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey as BufferSource,
        })
      }
      const json = subscription.toJSON()
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
          guestToken,
        }),
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Could not save subscription')
      if (ownerKeyRef.current !== startOwnerKey) return
      setEnabled(true)
      setHasBrowserSubscription(true)
      setMessage('Browser alerts enabled for this device.')
    } catch (error) {
      if (ownerKeyRef.current !== startOwnerKey) return
      setMessage(error instanceof Error ? error.message : 'Could not enable push')
    } finally {
      if (ownerKeyRef.current === startOwnerKey) {
        setBusy(false)
      }
    }
  }

  async function disable(): Promise<void> {
    const startOwnerKey = ownerKeyRef.current
    setBusy(true)
    setMessage(null)
    try {
      const subscription =
        (await readExistingSubscription()) ??
        ('serviceWorker' in navigator && 'PushManager' in window
          ? await (await navigator.serviceWorker.ready).pushManager.getSubscription()
          : null)
      if (subscription) {
        const res = await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: subscription.endpoint,
            guestToken,
          }),
        })
        const data = (await res.json()) as { error?: string }
        if (!res.ok) throw new Error(data.error ?? 'Could not disable browser alerts')
        await subscription.unsubscribe()
      }
      if (ownerKeyRef.current !== startOwnerKey) return
      setEnabled(false)
      setHasBrowserSubscription(false)
      setMessage('Browser alerts disabled for this device.')
    } catch (error) {
      if (ownerKeyRef.current !== startOwnerKey) return
      setMessage(error instanceof Error ? error.message : 'Could not disable browser alerts')
    } finally {
      if (ownerKeyRef.current === startOwnerKey) {
        setBusy(false)
      }
    }
  }

  const canDisable = enabled || hasBrowserSubscription

  return (
    <div className="rounded-lg border border-border bg-card/50 p-4 font-mono text-sm space-y-3">
      <h3 className="font-bold uppercase tracking-wider text-base">Browser alerts</h3>
      <p className="text-xs text-muted-foreground">
        Supplemental only. Same warning types and upgrades as email. Install to Home Screen on iOS
        to receive them. A warning ending is not an all-clear.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="font-mono" disabled={busy} onClick={() => void enable()}>
          {busy ? 'Updating…' : enabled ? 'Refresh browser alerts' : 'Enable browser alerts'}
        </Button>
        {canDisable ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="font-mono"
            disabled={busy}
            onClick={() => void disable()}
          >
            Disable browser alerts
          </Button>
        ) : null}
      </div>
      {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}
    </div>
  )
}
