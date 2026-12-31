import { act, renderHook, waitFor } from '@testing-library/react';
import { useFlightTiming } from '@/hooks/useFlightTiming';

const originalFetch = global.fetch;
const leg = {
  origin: 'KLAX', destination: 'KDAL', departed: '2026-12-31T18:46:00Z',
  canCheckSchedule: true, estimatedArrival: '2026-12-31T21:11:00Z',
};
const schedule = { provider: 'oag', departure: '2026-12-31T18:25:00Z', arrival: '2026-12-31T21:15:00Z' };
const response = (data: unknown) => ({ ok: true, json: async () => data }) as Response;
afterEach(() => {
  jest.useRealTimers();
  global.fetch = originalFetch;
});

it('loads once per leg, keeps the schedule through ETA updates and checks a new leg separately', async () => {
  jest.useFakeTimers();
  const fetcher = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValueOnce(response(leg))
    .mockResolvedValueOnce(response({ ...leg, schedule }))
    .mockResolvedValueOnce(response({ ...leg, estimatedArrival: '2026-12-31T21:20:00Z' }))
    .mockResolvedValueOnce(response({ ...leg, departed: '2027-01-01T18:45:00Z' }))
    .mockResolvedValueOnce(response({ ...leg, schedule })); // A late response for the previous day.
  global.fetch = fetcher;
  const { result } = renderHook(() => useFlightTiming('SWA2521'));
  await act(() => jest.advanceTimersByTimeAsync(0));
  expect(result.current.schedule).toEqual(schedule);
  await act(() => jest.advanceTimersByTimeAsync(300_000));
  expect(result.current.timing?.estimatedArrival).toBe('2026-12-31T21:20:00Z');
  expect(result.current.schedule).toEqual(schedule);
  await act(() => jest.advanceTimersByTimeAsync(300_000));
  await act(() => jest.advanceTimersByTimeAsync(0));
  expect(result.current.schedule).toBeUndefined();
  expect(result.current.scheduleMissing).toBe(true);
  expect(fetcher.mock.calls.map(([url]) => String(url).includes('schedule=1'))).toEqual([false, true, false, false, true]);
});

it('cancels a pending comparison when switching aircraft and ignores late responses', async () => {
  const pending = Promise.withResolvers<Response>();
  const fetcher = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValueOnce(response(leg))
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(response({ ...leg, canCheckSchedule: false }));
  global.fetch = fetcher;
  const { result, rerender } = renderHook((callsign: string) => useFlightTiming(callsign), { initialProps: 'SWA2521' });
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  expect(result.current.timing?.departed).toBe(leg.departed);
  const signal = fetcher.mock.calls[1][1]?.signal;
  rerender('AAL675');
  await act(async () => pending.resolve(response({ ...leg, schedule })));
  expect(signal?.aborted).toBe(true);
  expect(result.current.schedule).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(3);
});
