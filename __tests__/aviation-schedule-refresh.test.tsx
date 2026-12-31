import { act, renderHook } from '@testing-library/react';
import { useFlightTiming } from '@/hooks/useFlightTiming';

const originalFetch = global.fetch;
const leg = {
  origin: 'KLAX', destination: 'KDAL', departed: '2026-12-31T18:46:00Z',
  canCheckSchedule: true, estimatedArrival: '2026-12-31T21:11:00Z',
};
const schedule = { departure: '2026-12-31T18:25:00Z', arrival: '2026-12-31T21:15:00Z' };
const response = (data: unknown) => ({ ok: true, json: async () => data }) as Response;
afterEach(() => {
  jest.useRealTimers();
  global.fetch = originalFetch;
});

it('keeps an explicitly requested schedule through ETA updates and drops it on a new leg', async () => {
  jest.useFakeTimers();
  const fetcher = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValueOnce(response(leg))
    .mockResolvedValueOnce(response({ ...leg, schedule }))
    .mockResolvedValueOnce(response({ ...leg, estimatedArrival: '2026-12-31T21:20:00Z' }))
    .mockResolvedValueOnce(response({ ...leg, departed: '2027-01-01T18:45:00Z' }));
  global.fetch = fetcher;
  const { result } = renderHook(() => useFlightTiming('SWA2521'));
  await act(() => jest.advanceTimersByTimeAsync(0));
  expect(result.current.schedule).toBeUndefined();
  await act(() => result.current.checkSchedule());
  expect(result.current.schedule).toEqual(schedule);
  await act(() => jest.advanceTimersByTimeAsync(300_000));
  expect(result.current.timing?.estimatedArrival).toBe('2026-12-31T21:20:00Z');
  expect(result.current.schedule).toEqual(schedule);
  await act(() => jest.advanceTimersByTimeAsync(300_000));
  expect(result.current.schedule).toBeUndefined();
  expect(fetcher.mock.calls.map(([url]) => String(url).includes('schedule=1'))).toEqual([false, true, false, false]);
});
