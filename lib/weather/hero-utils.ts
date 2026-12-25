import type { WeatherData } from '@/lib/types'

/** The provider may start the series at the nearest hour, including the next one. */
export function isNightAtLocation(hours: WeatherData['hourlyForecast'], now: number): boolean | undefined {
  const seconds = now / 1000
  const hour = hours?.find(h => h.dt <= seconds && seconds < h.dt + 3600)
    ?? hours?.find(h => h.dt > seconds && h.dt - seconds <= 1800)
  return hour?.isDay == null ? undefined : !hour.isDay
}
