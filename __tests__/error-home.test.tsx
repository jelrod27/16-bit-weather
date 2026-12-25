import { fireEvent, render, screen } from '@testing-library/react'
import PageError from '@/app/error'
import AviationError from '@/app/aviation/error'
import DashboardError from '@/app/dashboard/error'
import RadarError from '@/app/radar/error'
import SpaceWeatherError from '@/app/space-weather/error'

it.each([
  ['page', PageError],
  ['aviation', AviationError],
  ['dashboard', DashboardError],
  ['radar', RadarError],
  ['space weather', SpaceWeatherError],
] as const)('keeps Home and Retry available on the %s error screen', (_, Fallback) => {
  const reset = jest.fn()
  render(<Fallback error={new Error('Network unavailable')} reset={reset} />)
  expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(reset).toHaveBeenCalledTimes(1)
})
