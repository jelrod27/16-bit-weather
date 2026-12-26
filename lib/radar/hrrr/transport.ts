import { isAbortError } from '@/lib/abort-error'

// Shared with playback so a slow forecast tile gets its full recovery window.
export const TILE_FETCH_TIMEOUT_MS = 8000

function isTransportFailure(error: unknown): boolean {
  return isAbortError(error) || (
    typeof error === 'object' && error !== null && 'name' in error &&
    (error.name === 'TypeError' || error.name === 'TimeoutError')
  )
}

/**
 * Cold IEM reads get one recovery attempt. A stalled connection used to
 * consume the whole deadline. Give it 70% of the budget alone, then let
 * either request finish. Both must read the body before claiming success.
 */
export async function withHrrrTransportRetry<T>(
  timeoutMs: number,
  attempt: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController()
  const { signal } = controller
  const deadline = setTimeout(() => controller.abort(), timeoutMs)
  const stalled = Symbol('stalled')
  const { promise: delay, resolve } = Promise.withResolvers<typeof stalled>()
  const timer = setTimeout(() => resolve(stalled), timeoutMs * 0.7)
  try {
    const first = attempt(signal)
    let result: T | typeof stalled
    try {
      result = await Promise.race([first, delay])
    } catch (error) {
      // Never start a second request in response to an HTTP rejection.
      if (signal.aborted || !isTransportFailure(error)) throw error
      return await attempt(signal)
    }
    if (result !== stalled) return result
    try {
      return await Promise.any([first, attempt(signal)])
    } catch (error) {
      // Preserve the upstream status or timeout for the route's diagnostics.
      if (error instanceof AggregateError) {
        throw error.errors.find(reason => !isTransportFailure(reason)) ?? error.errors[0]
      }
      throw error
    }
  } finally {
    clearTimeout(timer)
    clearTimeout(deadline)
    controller.abort()
  }
}
