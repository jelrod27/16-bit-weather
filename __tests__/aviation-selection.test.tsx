import { act, fireEvent, render, screen } from '@testing-library/react';
import AircraftSelectionPanel from '@/components/aviation/AircraftSelectionPanel';
import type { Aircraft } from '@/lib/aviation/aircraft-types';

const aircraft: Aircraft = {
  icao24: 'a12a7b', registration: 'N17401', callsign: 'UAL2096', typeCode: 'B39M',
  lat: 34, lon: -118, altitudeFt: 14000, onGround: false, groundSpeedKt: 340,
  trackDeg: 140, verticalRateFpm: 0, squawk: null, seenSec: 1, source: 'adsb.lol',
};
const current = {
  origin: 'KLAX', destination: 'KSJC', departed: '2026-12-31T23:00:00Z',
  estimatedArrival: '2027-01-01T01:00:00Z', fetchedAt: '2026-12-31T23:29:00Z',
  destinationAirport: { icao: 'KSJC', iata: 'SJC', lat: 37.36, lon: -121.93, name: 'San Jose' },
};
const standing = { origin: 'LAX', destination: 'DEN' };
const filed = {
  origin: 'KLAX', destination: 'KSJC', text: 'KLAX..AVE..KSJC', fetchedAt: current.fetchedAt,
  cycle: '2026-12-24', unresolved: [], fixes: [{ name: 'AVE', lat: 35.65, lon: -119.98 }],
};
const response = (data: unknown, ok = true) => ({ ok, json: async () => data }) as Response;
const original = global.fetch;

function select(areaFlights: Aircraft[] = []) {
  const times = jest.fn(async (): Promise<Response> => response(current));
  const photos = jest.fn(async (): Promise<Response> => response(null, false));
  if (areaFlights.length) {
    photos.mockResolvedValueOnce(response({ photos: [] })).mockResolvedValueOnce(response({
      photos: [{ photographer: 'Example', link: 'https://www.planespotters.net/photo/1',
        thumbnail: { src: 'https://t.plnspttrs.net/example.jpg' } }],
    }));
  }
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/timing?')) return times();
    if (url.includes('/photo?')) return photos();
    return response(standing);
  });
  const onRouteResolved = jest.fn();
  const panel = (updates: Partial<Aircraft> = {}) => (
    <AircraftSelectionPanel aircraft={{ ...aircraft, ...updates }} areaFlights={areaFlights} trail={[]}
      onClose={jest.fn()} onRouteResolved={onRouteResolved} />
  );
  const view = render(panel());
  return { times, photos, onRouteResolved, update: (changes: Partial<Aircraft>) => view.rerender(panel(changes)) };
}

beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date('2026-12-31T23:30:00Z')); });
afterEach(() => { global.fetch = original; jest.useRealTimers(); });
const refresh = () => act(async () => { await jest.advanceTimersByTimeAsync(300_000); });

it('automatically plots the current filing once and refreshes only changed geometry', async () => {
  const { times, onRouteResolved, update } = select();
  times.mockResolvedValueOnce(response({ ...current, filed }));
  expect(await screen.findByText(filed.text)).toBeVisible();
  expect(global.fetch).toHaveBeenCalledWith('/api/aviation/aircraft/timing?callsign=UAL2096&filed=1', expect.anything());
  expect(onRouteResolved).toHaveBeenLastCalledWith(expect.objectContaining({ filed, destination: 'KSJC' }));
  expect(screen.queryByRole('button', { name: /filed route/i })).toBeNull();
  onRouteResolved.mockClear();
  update({ lat: 35, altitudeFt: 15500 });
  expect(times).toHaveBeenCalledTimes(1);
  times.mockResolvedValueOnce(response({ ...current, filed: { ...filed, fetchedAt: '2026-12-31T23:34:00Z' } }));
  await refresh();
  expect(onRouteResolved).not.toHaveBeenCalled();
  const amended = { ...filed, text: 'KLAX..KSJC', fixes: [] };
  times.mockResolvedValueOnce(response({ ...current, filed: amended }));
  await refresh();
  expect(onRouteResolved).toHaveBeenLastCalledWith(expect.objectContaining({ filed: amended }));
  await refresh();
  expect(screen.queryByText(amended.text)).toBeNull();
  expect(onRouteResolved.mock.lastCall?.[0].filed).toBeUndefined();
  expect(screen.getByRole('progressbar')).toBeVisible();
});

it('keeps live times and the schedule while retrying a missing filing', async () => {
  const { times } = select();
  const pending = Promise.withResolvers<Response>();
  const leg = { ...current, canCheckSchedule: true };
  times.mockResolvedValueOnce(response(leg))
    .mockResolvedValueOnce(response({ ...leg, schedule: {
      provider: 'oag', departure: current.departed, arrival: current.estimatedArrival,
    } }))
    .mockReturnValueOnce(pending.promise);
  await screen.findByRole('link', { name: 'OAG schedule' });
  fireEvent.click(screen.getByRole('button', { name: 'Retry filed route' }));
  expect(screen.getByText('Checking filed route…')).toBeVisible();
  expect(screen.getByRole('progressbar')).toBeVisible();
  expect(screen.getByRole('link', { name: 'OAG schedule' })).toBeVisible();
  await act(async () => pending.resolve(response({ ...leg, filed })));
  expect(screen.getByText(filed.text)).toBeVisible();
  expect(times).toHaveBeenCalledTimes(3);
});

it('retries a failed automatic lookup and clears the filing on landing', async () => {
  const { times, update, onRouteResolved } = select();
  times.mockResolvedValueOnce(response(null, false)).mockResolvedValueOnce(response({ ...current, filed }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry filed route' }));
  expect(await screen.findByText(filed.text)).toBeVisible();
  update({ onGround: true });
  expect(screen.queryByText(filed.text)).toBeNull();
  expect(onRouteResolved.mock.lastCall?.[0].filed).toBeUndefined();
  await refresh();
  expect(times).toHaveBeenCalledTimes(2);
});

it('does not route the weather brief back to an unrelated leg after a timing failure', async () => {
  const { times, onRouteResolved } = select();
  expect(await screen.findByText('San Jose')).toBeVisible();
  times.mockResolvedValueOnce(response(null, false));
  await refresh();
  expect(screen.getByText(/Route unknown/)).toBeVisible();
  expect(onRouteResolved).toHaveBeenLastCalledWith({ origin: null, destination: null });
});

it('updates the clock without refitting the same route or accepting a superseded response', async () => {
  const { times, onRouteResolved } = select();
  await screen.findByText('San Jose');
  onRouteResolved.mockClear();
  const older = Promise.withResolvers<Response>();
  times.mockReturnValueOnce(older.promise);
  await refresh();
  await refresh();
  await act(async () => { older.resolve(response(null)); });
  expect(screen.getByText('San Jose')).toBeVisible();
  expect(onRouteResolved).not.toHaveBeenCalled();
});

it('does not revive old timing after landing or restart throttled photo lookups on type changes', async () => {
  const { times, photos, update } = select();
  await screen.findByText('San Jose');
  update({ onGround: true, typeCode: null });
  expect(screen.queryByText(/Destination DEN/)).toBeNull();
  times.mockReturnValueOnce(new Promise<Response>(() => {}));
  update({ onGround: false });
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(photos).toHaveBeenCalledTimes(1);
});

it('hides a fleet example if a poll corrects the aircraft type', async () => {
  const { photos, update } = select([{ ...aircraft, icao24: 'a12345', registration: 'N12345' }]);
  expect(await screen.findByRole('img', { name: /Fleet example/ })).toBeVisible();
  update({ typeCode: 'B38M' });
  expect(screen.queryByRole('img')).toBeNull();
  expect(photos).toHaveBeenCalledTimes(2);
});

it('lets a user retry a missed schedule without reselecting the aircraft', async () => {
  const { times } = select();
  const leg = { ...current, canCheckSchedule: true };
  times.mockResolvedValueOnce(response(leg))
    .mockResolvedValueOnce(response(null, false))
    .mockResolvedValueOnce(response(leg))
    .mockResolvedValueOnce(response({ ...leg, schedule: { provider: 'aviationstack', departure: '2026-12-31T22:45:00Z', arrival: current.estimatedArrival } }));
  expect(screen.queryByRole('button', { name: 'Check airline schedule' })).toBeNull();
  await screen.findByText(/Airline schedule unavailable/);
  expect(screen.getByRole('progressbar')).toBeVisible();
  await refresh();
  fireEvent.click(screen.getByRole('button', { name: 'Retry schedule' }));
  expect(await screen.findByText('15 min late')).toBeVisible();
  expect(screen.queryByText(/Airline schedule unavailable/)).toBeNull();
  expect(screen.getByRole('link', { name: 'Aviationstack schedule' })).toHaveAttribute('href', 'https://aviationstack.com/');
  expect(times).toHaveBeenCalledTimes(4);
});

it('shows the flight clocks immediately and fills in the schedule without a second click', async () => {
  const { times, update } = select();
  const pending = Promise.withResolvers<Response>();
  const leg = { ...current, canCheckSchedule: true };
  times.mockResolvedValueOnce(response(leg)).mockReturnValueOnce(pending.promise);
  expect(await screen.findByRole('progressbar')).toBeVisible();
  expect(screen.getByText('Checking schedule…')).toBeVisible();
  expect(screen.queryByRole('button', { name: /schedule/i })).toBeNull();
  update({ altitudeFt: 15500 });
  await act(async () => pending.resolve(response({ ...leg, schedule: {
    provider: 'oag', departure: '2026-12-31T22:45:00Z', arrival: '2027-01-01T01:05:00Z',
  } })));
  expect(screen.getByText('15 min late')).toBeVisible();
  expect(screen.getByText('5 min early')).toBeVisible();
  expect(screen.getByRole('link', { name: 'OAG schedule' })).toBeVisible();
  expect(times).toHaveBeenCalledTimes(2);
});
