import { isAbortError } from '@/lib/abort-error'

// Server requests may finish and populate the cache after autoplay moves on.
export const TILE_FETCH_TIMEOUT_MS = 8000

export function isHrrrTransportFailure(error: unknown): boolean {
  return isAbortError(error) || (
    typeof error === 'object' && error !== null && 'name' in error &&
    (error.name === 'TypeError' || error.name === 'TimeoutError')
  )
}

/**
 * Cold IEM reads get one recovery attempt. After the stall threshold,
 * let either request finish within the original deadline. Both must
 * read the body before claiming success.
 */
export async function withHrrrTransportRetry<T>(
  timeoutMs: number,
  attempt: (signal: AbortSignal) => Promise<T>,
  stallMs = timeoutMs * 0.7,
): Promise<T> {
  const controller = new AbortController()
  const { signal } = controller
  const deadline = setTimeout(() => controller.abort(), timeoutMs)
  const stalled = Symbol('stalled')
  const { promise: delay, resolve } = Promise.withResolvers<typeof stalled>()
  const timer = setTimeout(() => resolve(stalled), stallMs)
  try {
    const first = attempt(signal)
    let result: T | typeof stalled
    try {
      result = await Promise.race([first, delay])
    } catch (error) {
      // Never start a second request in response to an HTTP rejection.
      if (signal.aborted || !isHrrrTransportFailure(error)) throw error
      return await attempt(signal)
    }
    if (result !== stalled) return result
    try {
      return await Promise.any([first, attempt(signal)])
    } catch (error) {
      // Preserve the upstream status or timeout for the route's diagnostics.
      if (error instanceof AggregateError) {
        throw error.errors.find(reason => !isHrrrTransportFailure(reason)) ?? error.errors[0]
      }
      throw error
    }
  } finally {
    clearTimeout(timer)
    clearTimeout(deadline)
    controller.abort()
  }
}
