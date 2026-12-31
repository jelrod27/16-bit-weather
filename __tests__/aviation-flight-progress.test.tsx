import { act, render, screen } from '@testing-library/react';
import FlightProgress from '@/components/aviation/FlightProgress';

const departed = '2026-12-31T23:00:00Z';
const arrival = '2027-01-01T01:00:00Z';

beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date('2026-12-31T23:30:00Z')); });
afterEach(() => { jest.useRealTimers(); });

it('advances elapsed time and counts down across UTC midnight', () => {
  render(<FlightProgress departed={departed} estimatedArrival={arrival}
    departureTimeZone="America/Los_Angeles" arrivalTimeZone="America/Denver" />);
  expect(screen.getByText('30m')).toBeVisible();
  expect(screen.getByText('1h 30m')).toBeVisible();
  expect(screen.getByText('3:00 PM PST')).toHaveAttribute('datetime', departed);
  expect(screen.getByText('6:00 PM MST')).toHaveAttribute('datetime', arrival);
  expect(screen.getAllByText(/Dec 31/)).toHaveLength(2);
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  act(() => { jest.advanceTimersByTime(45 * 60_000); });
  expect(screen.getByText('1h 15m')).toBeVisible();
  expect(screen.getByText('45m')).toBeVisible();
  expect(screen.getAllByText(/Dec 31/)).toHaveLength(2);
  act(() => { jest.advanceTimersByTime(45 * 60_000); });
  expect(screen.getByText('ETA passed')).toBeVisible();
  expect(screen.queryByRole('progressbar')).toBeNull();
});

it('never infers an arrival from a missing estimate or a departure from a future filing', () => {
  const { rerender } = render(<FlightProgress departed={departed} />);
  expect(screen.getByText('30m')).toBeVisible();
  expect(screen.getByText('Unavailable')).toBeVisible();
  expect(screen.queryByRole('progressbar')).toBeNull();
  rerender(<FlightProgress departed={arrival} />);
  expect(screen.queryByText('In air')).toBeNull();
});

it('shows the correct local arrival date across the international date line', () => {
  render(<FlightProgress departed={departed} estimatedArrival={arrival}
    departureTimeZone="Pacific/Honolulu" arrivalTimeZone="Pacific/Auckland" />);
  expect(screen.getByText('Departed').parentElement).toHaveTextContent('Dec 31');
  expect(screen.getByText('Est. arrival').parentElement).toHaveTextContent('Jan 1');
  expect(screen.getByText('1:00 PM HST')).toBeVisible();
  expect(screen.getByText(/2:00 PM/)).toBeVisible();
});

it('uses the airport offset at each event on a daylight saving transition', () => {
  jest.setSystemTime(new Date('2026-03-08T07:00:00Z'));
  render(<FlightProgress departed="2026-03-08T06:30:00Z" estimatedArrival="2026-03-08T07:30:00Z"
    departureTimeZone="America/New_York" arrivalTimeZone="America/New_York" />);
  expect(screen.getByText('1:30 AM EST')).toBeVisible();
  expect(screen.getByText('3:30 AM EDT')).toBeVisible();
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
});

it('labels only unknown or unsupported zones in UTC', () => {
  const { rerender } = render(<FlightProgress departed={departed} estimatedArrival={arrival}
    departureTimeZone="America/Phoenix" arrivalTimeZone="Invalid/Zone" />);
  expect(screen.getByText('4:00 PM MST')).toBeVisible();
  expect(screen.getByText('1:00 AM UTC')).toBeVisible();
  rerender(<FlightProgress departed={departed} estimatedArrival={arrival} arrivalTimeZone="America/New_York" />);
  expect(screen.getByText('11:00 PM UTC')).toBeVisible();
  expect(screen.getByText('8:00 PM EST')).toBeVisible();
});

it.each(['2026-12-31T22:59:00Z', '2027-01-02T00:00:00Z'])(
  'keeps the filed departure visible without an unreliable countdown at %s',
  now => {
    jest.setSystemTime(new Date(now));
    render(<FlightProgress departed={departed} estimatedArrival={arrival}
      departureTimeZone="America/Los_Angeles" arrivalTimeZone="America/Denver" />);
    expect(screen.getByText('3:00 PM PST')).toHaveAttribute('datetime', departed);
    expect(screen.queryByText('In air')).toBeNull();
    expect(screen.queryByText('Est. left')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  },
);

it('compares each airport independently and leaves a missing ETA unclassified', () => {
  const schedule = { provider: 'oag' as const, departure: '2026-12-31T22:35:00Z', arrival: '2027-01-01T01:05:00Z' };
  const props = { schedule, departed, departureTimeZone: 'America/Los_Angeles', arrivalTimeZone: 'America/Denver' };
  const { rerender } = render(<FlightProgress {...props} estimatedArrival={arrival} />);
  expect(screen.getByText('2:35 PM PST')).toHaveAttribute('datetime', schedule.departure);
  expect(screen.getByText('6:05 PM MST')).toHaveAttribute('datetime', schedule.arrival);
  expect(screen.getByText('25 min late')).toBeVisible();
  expect(screen.getByText('5 min early')).toBeVisible();
  rerender(<FlightProgress {...props} />);
  expect(screen.getByText('6:05 PM MST')).toBeVisible();
  expect(screen.queryByText(/early|on time/i)).toBeNull();
  expect(screen.getByText('Unavailable')).toBeVisible();
});

it('uses elapsed minutes across a clock change and shows the scheduled day if different', () => {
  jest.setSystemTime(new Date('2026-03-08T07:30:00Z'));
  render(<FlightProgress departed="2026-03-08T07:05:00Z" estimatedArrival="2026-03-09T04:00:30Z"
    departureTimeZone="America/New_York" arrivalTimeZone="America/New_York"
    schedule={{ provider: 'oag', departure: '2026-03-08T06:55:00Z', arrival: '2026-03-09T03:55:00Z' }} />);
  expect(screen.getByText('10 min late')).toBeVisible();
  expect(screen.getByText('Scheduled · Mar 8')).toBeVisible();
  expect(screen.getByText('5 min late')).toBeVisible();
});
