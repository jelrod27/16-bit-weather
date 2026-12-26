import { act, render, screen } from '@testing-library/react';
import AlertTicker, { type AviationAlert } from '@/components/aviation/AlertTicker';

it('shows the remaining advisory when a refresh removes the current ticker position', () => {
  jest.useFakeTimers();
  try {
    const icing: AviationAlert = {
      id: 'ice', type: 'AIRMET', hazard: 'Icing', severity: 'unknown',
      region: 'CONUS', validFrom: '21:00Z', validTo: '03:00Z', text: 'Icing',
    };
    const turbulence: AviationAlert = { ...icing, id: 'turb', hazard: 'Turbulence', severity: 'moderate' };
    const { rerender } = render(<AlertTicker alerts={[turbulence, icing]} />);
    act(() => { jest.advanceTimersByTime(8000); });
    expect(screen.getByLabelText('Alert 2 of 2')).toBeInTheDocument();

    rerender(<AlertTicker alerts={[icing]} />);
    act(() => { jest.advanceTimersByTime(3000); });
    expect(screen.getByLabelText('Alert 1 of 1')).toBeInTheDocument();
    expect(screen.getByText(/ICING \(INTENSITY UNKNOWN\)/)).toBeInTheDocument();
  } finally {
    jest.useRealTimers();
  }
});
