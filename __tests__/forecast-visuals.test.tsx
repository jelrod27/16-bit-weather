import { render, screen } from '@testing-library/react'
import { MoonPhaseIcon } from '@/components/moon-phase-icon'
import Forecast from '@/components/forecast'
import { PixelTemperature } from '@/components/weather/pixel-temperature'
import { ForecastScene } from '@/components/weather/forecast-scene'
import { CITY_DATA } from '@/lib/cities'
import { forecastAtlas, forecastLandscape } from '@/lib/weather/forecast-landscape'
import { windDirectionToDegrees } from '@/lib/weather-severity'
import { isNightAtLocation } from '@/lib/weather/hero-utils'
import type { EnhancedHourlyForecast } from '@/lib/types'

const hour: EnhancedHourlyForecast = {
  dt: 3600, time: '1 AM', temp: 0, precipChance: null, condition: 'Snow', description: 'Snow',
}

it('uses location daylight and handles a series starting at the nearest hour', () => {
  const night = { ...hour, isDay: false }
  expect(isNightAtLocation([night], 1800_000)).toBe(true)
  expect(isNightAtLocation([{ ...hour, dt: 0, isDay: true }, night], 3400_000)).toBe(false)
  expect(isNightAtLocation([night], 7200_000)).toBeUndefined()
  expect(isNightAtLocation([hour], 3600_000)).toBeUndefined()
  expect(isNightAtLocation([], 3600_000)).toBeUndefined()
})

it('does not draw north when the bearing is unknown', () => {
  expect(windDirectionToDegrees('N')).toBe(0)
  expect(windDirectionToDegrees('SSW')).toBe(202.5)
  expect(windDirectionToDegrees('Variable')).toBeNull()
  expect(windDirectionToDegrees('')).toBeNull()
})

it.each([[-12, '°C'], [0, '°F'], [105, '°F']] as const)('keeps the temperature %i%s available as text', (value, unit) => {
  render(<PixelTemperature value={value} unit={unit} />)
  const reading = screen.getByTestId('temperature-value')
  expect(reading).toHaveTextContent(`${value}${unit}`)
  expect(reading).toHaveAttribute('data-long', String(String(value).length > 2))
  expect(reading.querySelector('.sr-only')).toBeNull()
})

it('plots each day against the same scale, handling zero, missing and constant readings', () => {
  const day = { day: 'Friday', condition: 'Clear', description: 'Sunny', lowTemp: -5, highTemp: 0 }
  const view = render(<Forecast forecast={[
    day, { ...day, lowTemp: 0, highTemp: 5 }, { ...day, highTemp: NaN },
  ]} />)
  const bars = view.container.querySelectorAll('.day-range > span')
  expect(bars).toHaveLength(2)
  expect(bars[0]).toHaveStyle({ left: '0%', right: '50%' })
  expect(bars[1]).toHaveStyle({ left: '50%', right: '0%' })
  expect(view.container).not.toHaveTextContent('NaN')
  view.rerender(<Forecast forecast={[{ ...day, lowTemp: 0 }]} />)
  expect(view.container.querySelector('.day-range > span')).toHaveStyle({ left: '50%', right: '50%' })
})

it.each([
  [34.0522, -118.2437, 'los-angeles'], [34.134, -118.321, 'los-angeles'],
  [33.77, -118.19, 'palm-coast'], [36.17, -115.14, 'strip'],
  [40.71, -74.01, 'new-york'], [37.77, -122.42, 'golden-gate'], [37.66, -121.87, 'east-bay'],
  [47.61, -122.33, 'seattle'], [39.74, -104.99, 'rockies'], [33.45, -112.07, 'sonoran'],
  [51.51, -0.13, 'london'], [48.86, 2.35, 'paris'], [41.88, -87.63, 'chicago'],
  [43.65, -79.38, 'toronto'], [35.68, 139.65, 'tokyo'], [-33.87, 151.21, 'sydney'],
  [91, -74, 'horizon'], [39, 181, 'horizon'], [0, 0, 'horizon'],
  [25.76, -80.19, 'palm-coast'], [33.66, -95.55, 'horizon'], [NaN, 0, 'horizon'],
] as const)('matches the forecast pin at %f,%f to %s', (lat, lon, area) => {
  expect(forecastLandscape({ lat, lon })).toBe(area)
})

it('keeps every city in sync with the illustration index, even in overlapping metros', () => {
  for (const slug of Object.keys(CITY_DATA) as Array<keyof typeof CITY_DATA>) {
    const [lat, lon, , art] = forecastAtlas[slug]
    expect({ lat, lon }).toEqual({ lat: CITY_DATA[slug].lat, lon: CITY_DATA[slug].lon })
    expect(forecastLandscape(CITY_DATA[slug])).toBe(art)
  }
})

it('replaces the skyline when the forecast pin changes and falls back when coordinates are absent', () => {
  const view = render(<ForecastScene area="new-york" kind="clear" night={false} />)
  expect(view.container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  expect(view.container.querySelector('.sky-disc')).toBeInTheDocument()
  view.rerender(<ForecastScene area={forecastLandscape(undefined)} kind="rain" night />)
  expect(view.container.querySelector('svg')).toHaveAttribute('data-landscape', 'horizon')
  expect(view.container.querySelector('.sky-disc')).toBeNull()
})

it.each([
  ['Waxing Crescent', 10, 1, 0],
  ['Waning Crescent', 10, 0, 1],
  ['Waxing Gibbous', 90, 1, 1],
  ['Waning Gibbous', 90, 0, 0],
] as const)('draws %s with the correct lit side and area', (phase, illumination, edge, terminator) => {
  render(<MoonPhaseIcon phase={phase} illumination={illumination} />)
  const moon = screen.getByRole('img', { name: `${phase}, ${illumination}% illuminated` })
  expect(moon.querySelector('path')).toHaveAttribute('d',
    `M 50 5 A 45 45 0 0 ${edge} 50 95 A 36 45 0 0 ${terminator} 50 5 Z`)
})

it('shows dark, half and fully illuminated disks without a degenerate arc', () => {
  const view = render(<MoonPhaseIcon phase="New Moon" illumination={0} />)
  expect(view.container.querySelector('path')).toBeNull()
  view.rerender(<MoonPhaseIcon phase="First Quarter" illumination={50} />)
  expect(view.container.querySelector('path')).toHaveAttribute('d', 'M 50 5 A 45 45 0 0 1 50 95 L 50 5 Z')
  view.rerender(<MoonPhaseIcon phase="Full Moon" illumination={100} />)
  expect(view.container.querySelector('path')).toHaveAttribute('d', 'M 50 5 A 45 45 0 0 1 50 95 A 45 45 0 0 1 50 5 Z')
})
