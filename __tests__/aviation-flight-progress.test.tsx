import { act, render, screen } from '@testing-library/react';
import FlightProgress from '@/components/aviation/FlightProgress';

const departed = '2026-12-31T23:00:00Z';
const arrival = '2027-01-01T01:00:00Z';

beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date('2026-12-31T23:30:00Z')); });
afterEach(() => { jest.useRealTimers(); });

it('advances elapsed time and counts down across UTC midnight', () => {
  render(<FlightProgress departed={departed} estimatedArrival={arrival} />);
  expect(screen.getByText('30m')).toBeVisible();
  expect(screen.getByText('1h 30m')).toBeVisible();
  expect(screen.getByText('UTC +1d')).toBeVisible();
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  act(() => { jest.advanceTimersByTime(45 * 60_000); });
  expect(screen.getByText('1h 15m')).toBeVisible();
  expect(screen.getByText('45m')).toBeVisible();
  expect(screen.getByText('UTC')).toBeVisible();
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
