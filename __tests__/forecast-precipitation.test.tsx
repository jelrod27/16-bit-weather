/**
 * Unit test for precipitation probability display in forecast cards
 */

import { fireEvent, render, screen } from '@testing-library/react';
import Forecast from '@/components/forecast';

describe('Forecast precipitation display', () => {
  it('distinguishes zero, absent and positive chances and opens a complete day', () => {
    const forecast = [
      {
        day: 'Monday',
        highTemp: 72,
        lowTemp: 55,
        condition: 'rainy',
        description: 'Slight rain',
        details: { precipitationChance: 80 },
      },
      {
        day: 'Tuesday',
        highTemp: 68,
        lowTemp: 50,
        condition: 'sunny',
        description: 'Clear sky',
        details: { precipitationChance: 0 },
      },
    ];

    const select = jest.fn();
    const third = { ...forecast[0], day: 'Wednesday', description: 'Thunderstorms with heavy hail', details: {} };
    render(<Forecast forecast={[...forecast, third]} selectedDay={2} onDayClick={select} />);

    // The card with 80% precip should show the percentage
    expect(screen.getByText('80%')).toBeTruthy();
    expect(screen.getByText('0%')).toBeVisible();
    const day = screen.getByRole('button', { name: /Wednesday.*precipitation unavailable/i });
    expect(day).toHaveTextContent('Thunderstorms with heavy hail');
    expect(day).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(day);
    expect(select).toHaveBeenCalledWith(2);
  });
});
