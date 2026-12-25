import { getCache } from '@vercel/functions'
import { createWeatherCache } from '@/lib/cache/weather-cache'

jest.mock('@vercel/functions', () => ({ getCache: jest.fn() }))
const shared = new Map<string, unknown>()
const deployment = process.env.VERCEL_DEPLOYMENT_ID
const make = () => createWeatherCache<string>({ name: 'test', ttlMs: 60_000, maxEntries: 10 })

beforeEach(() => {
  jest.useFakeTimers()
  shared.clear()
  process.env.VERCEL_DEPLOYMENT_ID = 'preview'
  jest.mocked(getCache).mockReturnValue({
    get: async (key: string) => shared.get(key),
    set: async (key: string, value: unknown) => { shared.set(key, value) },
  } as ReturnType<typeof getCache>)
})

afterEach(() => {
  jest.useRealTimers()
  if (deployment === undefined) delete process.env.VERCEL_DEPLOYMENT_ID
  else process.env.VERCEL_DEPLOYMENT_ID = deployment
})

it('shares across instances without resetting the original deadline or crossing deployments', async () => {
  const read = jest.fn().mockResolvedValue('rain')
  const cold = make()
  await make().load('pin', read)
  jest.advanceTimersByTime(59_000)
  expect(await cold.load('pin', read)).toBe('rain')
  expect(read).toHaveBeenCalledTimes(1)
  jest.advanceTimersByTime(1001)
  await cold.load('pin', read)
  expect(read).toHaveBeenCalledTimes(2)
  process.env.VERCEL_DEPLOYMENT_ID = 'other'
  await make().load('pin', read)
  expect(read).toHaveBeenCalledTimes(3)
})

it('coalesces concurrent reads and discards failures and incomplete coverage', async () => {
  const read = jest.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValueOnce('partial').mockResolvedValue('ok')
  const worker = make()
  const load = () => worker.load('pin', read, result => result === 'ok')
  await expect(load()).rejects.toThrow('busy')
  expect(await Promise.all([load(), load()])).toEqual(['partial', 'partial'])
  expect(shared.size).toBe(0)
  expect(await load()).toBe('ok')
  expect(read).toHaveBeenCalledTimes(3)
})

it('continues to the provider if the runtime cache fails or hangs', async () => {
  jest.mocked(getCache).mockImplementationOnce(() => { throw new Error('no cache') })
  expect(await make().load('pin', async () => 'fresh')).toBe('fresh')
  jest.mocked(getCache).mockReturnValueOnce({
    get: () => new Promise(() => {}), set: async () => {},
  } as ReturnType<typeof getCache>)
  const result = make().load('pin', async () => 'latest')
  await jest.advanceTimersByTimeAsync(155)
  expect(await result).toBe('latest')
})
