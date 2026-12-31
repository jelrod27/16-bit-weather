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
    .mockResolvedValueOnce(response({ ...leg, schedule: { provider: 'aviationstack', departure: '2026-12-31T22:45:00Z', arrival: current.estimatedArrival } }));
  fireEvent.click(await screen.findByRole('button', { name: 'Check airline schedule' }));
  await screen.findByText(/Airline schedule unavailable/);
  expect(screen.getByRole('progressbar')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Retry schedule' }));
  expect(await screen.findByText('15 min late')).toBeVisible();
  expect(screen.queryByText(/Airline schedule unavailable/)).toBeNull();
  expect(screen.getByRole('link', { name: 'Aviationstack schedule' })).toHaveAttribute('href', 'https://aviationstack.com/');
  expect(times).toHaveBeenCalledTimes(3);
});
