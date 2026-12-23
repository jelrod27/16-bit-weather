import { isAbortError } from '@/lib/abort-error'

/** Let a slow IEM request finish. Only an early transport failure can retry,
 * using the time left on the original deadline. Never repeat HTTP responses. */
export async function withHrrrTransportRetry<T>(
  timeoutMs: number,
  attempt: (remainingMs: number) => Promise<T>,
): Promise<T> {
  const deadline = Date.now() + timeoutMs
  try {
    return await attempt(timeoutMs)
  } catch (error) {
    const remaining = deadline - Date.now()
    const transportFailure = isAbortError(error) || (
      typeof error === 'object' && error !== null && 'name' in error &&
      (error.name === 'TypeError' || error.name === 'TimeoutError')
    )
    if (!transportFailure || remaining <= 0) throw error
    return attempt(remaining)
  }
}
