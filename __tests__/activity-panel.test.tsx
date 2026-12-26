import { act, render, screen } from '@testing-library/react'
import { ActivityPanel } from '@/components/warnings/activity-panel'
import { INTERVAL, type ActivitySnapshot } from '@/lib/warnings/activity'

const originalFetch = global.fetch
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
  global.fetch = originalFetch
})

it('recovers from a stalled history request and cancels the next poll on unmount', async () => {
  jest.useFakeTimers()
  const deadline = new AbortController()
  const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal)
  const signals: AbortSignal[] = []
  global.fetch = jest.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_, reject) => {
    const signal = init!.signal!
    signals.push(signal)
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  const now = new Date().toISOString()
  const activity: ActivitySnapshot = {
    id: 'national', sourceAt: now, publishedAt: now, version: 1, complete: true, segments: 1,
    counts: { warning: 1, watch: 0, advisory: 0, other: 0 }, drivers: [], marine: 0, unresolved: 0, missingZones: 0,
  }
  const view = render(<ActivityPanel activity={activity} status="current" history loading={false} browse={jest.fn()} />)
  expect(timeout).toHaveBeenCalledWith(10_000)
  await act(async () => { deadline.abort(new DOMException('Timed out', 'TimeoutError')) })
  expect(screen.getByText('Warning history unavailable.')).toBeVisible()
  await act(async () => { await jest.advanceTimersByTimeAsync(INTERVAL) })
  expect(signals).toHaveLength(2)
  expect(signals[1].aborted).toBe(false)
  view.unmount()
  expect(signals[1].aborted).toBe(true)
})
