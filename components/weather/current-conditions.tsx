import { Sun, Thermometer, Droplets, Gauge, Wind, CloudRain, Eye, Leaf, ArrowDown, ArrowUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { MetricInfoTooltip } from '@/components/metric-info-tooltip'
import { PollenDisplay } from '@/components/pollen-display'
import { themeTokens } from '@/lib/theme-tokens'
import { DEFAULT_THEME, isLightTheme } from '@/lib/theme-config'
import { getTodayForecast } from '@/lib/weather/daily-forecast'
import { getFeelsLike } from '@/lib/weather/current-readings'
import { getUVSeverity, getHumiditySeverity, getPressureCategory, getWindSeverity, getVisibilitySeverity, windDirectionToDegrees, getSeverityTextColor } from '@/lib/weather-severity'
import type { ReactElement } from 'react'
import type { WeatherData } from '@/lib/types'
import type { ThemeType } from '@/lib/theme-config'

interface CurrentConditionsProps {
  weather: WeatherData
  theme: string
  precipitation?: { rain24h: number; snow24h: number } | null
}
const METRIC_CARD = 'weather-metric-card relative min-w-0 border border-border bg-card shadow-sm [overflow-wrap:anywhere]'

/** Point to the bearing the wind comes from, matching the direction label. */
function WindCompass({ degrees }: { degrees: number }): ReactElement {
  return (
    <svg aria-hidden="true" className="wind-compass text-primary" viewBox="-26 -26 52 52">
      <circle r="22" stroke="currentColor" opacity=".25" fill="none" />
      <path stroke="currentColor" d="M0 22v-4M22 0h-4M-22 0h4M15 15l-2-2M-15 15l2-2M-15-15l2 2M15-15l-2 2" />
      <path stroke="currentColor" strokeWidth="1.5" fill="none" d="M-2-18v-7l4 7v-7" />
      <g transform={`rotate(${degrees})`} fill="currentColor">
        <path d="M-5 0L0-15 5 0z" />
        <path d="M-5 0L0 15 5 0z" opacity=".25" />
      </g>
      <circle r="2" fill="currentColor" />
    </svg>
  )
}

export function CurrentConditions({ weather, theme, precipitation }: CurrentConditionsProps): ReactElement {
  const themeClasses = themeTokens.weather
  const uvValue = Number.isFinite(weather.uvIndex) ? weather.uvIndex : null
  const humidityValue = Number.isFinite(weather.humidity) ? weather.humidity : null
  const windValue = Number.isFinite(weather.wind?.speed) ? weather.wind.speed : null
  const unavailable = { label: 'Unavailable', textColor: 'hsl(var(--muted-foreground))', bgColor: '#94a3b8', percentage: 0 }
  const uvSeverity = uvValue === null ? unavailable : getUVSeverity(uvValue)
  const humiditySeverity = humidityValue === null ? unavailable : getHumiditySeverity(humidityValue)
  const hasPressure = Number.isFinite(parseFloat(weather.pressure))
  const precipitationTotal = precipitation && Number.isFinite(precipitation.rain24h) && Number.isFinite(precipitation.snow24h)
    ? precipitation.rain24h + precipitation.snow24h : null
  const pressureCategory = hasPressure ? getPressureCategory(weather.pressure) : unavailable
  const windUnit = weather.unit === '°C' ? 'km/h' : 'mph'
  const windSeverity = windValue === null ? unavailable : getWindSeverity(windValue, windUnit)
  const windDeg = windDirectionToDegrees(weather.wind?.direction || '')
  const visibilityMi = getTodayForecast(weather)?.details?.visibility
  const visibilitySeverity = visibilityMi != null && Number.isFinite(visibilityMi) ? getVisibilitySeverity(visibilityMi) : null
  const { feelsLike, feelsLikeDelta } = getFeelsLike(weather)
  const deltaWarmClass = isLightTheme(theme) ? 'text-rose-700' : 'text-rose-400'
  const deltaSameClass = isLightTheme(theme) ? 'text-emerald-800' : 'text-emerald-400'
  const severityText = (color: string): string => getSeverityTextColor(color, isLightTheme(theme))
  return <section aria-label="Current conditions">
    <h2 className="forecast-title mb-2">Current conditions</h2>
    <div className="condition-grid grid grid-cols-1 gap-4 sm:auto-rows-fr sm:grid-cols-2 xl:grid-cols-4">

        {/* UV Index */}
        <Card className={METRIC_CARD}>
          <MetricInfoTooltip metricId="uv-index" />
          <CardHeader className="metric-heading p-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Sun size={17} className="shrink-0 text-primary" />
              UV Index
            </CardTitle>
          </CardHeader>
          <CardContent className="metric-reading p-0">
            <p className={cn("metric-value font-bold tabular-nums tracking-tight", themeClasses.text)}>
              {uvValue ?? 'N/A'}
            </p>
            <Badge
              variant="outline"
              className="border-0 px-2 text-xs"
              style={{ color: severityText(uvSeverity.textColor), backgroundColor: `${uvSeverity.bgColor}20` }}
            >
              {uvSeverity.label}
            </Badge>
            {uvValue != null && <Progress
              aria-label="UV index severity"
              aria-valuetext={`UV index ${uvValue}, ${uvSeverity.label}`}
              value={uvSeverity.percentage}
              className="metric-scale rounded-none"
              indicatorColor={uvSeverity.bgColor}
            />}
          </CardContent>
        </Card>

        {/* Feels Like */}
        <Card className={METRIC_CARD}>
          <MetricInfoTooltip metricId="feels-like" />
          <CardHeader className="metric-heading p-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Thermometer size={17} className="shrink-0 text-primary" />
              Feels Like
            </CardTitle>
          </CardHeader>
          <CardContent className="metric-reading p-0">
            <p className={cn("metric-value font-bold tabular-nums tracking-tight", themeClasses.text)}>
              {feelsLike != null ? `${feelsLike}°` : 'Unavailable'}
            </p>
            {feelsLike != null && feelsLikeDelta != null && feelsLikeDelta !== 0 && (
              <div className="flex items-center gap-1">
                {feelsLikeDelta < 0 ? (
                  <ArrowDown size={14} className="text-primary" />
                ) : (
                  <ArrowUp size={14} className={deltaWarmClass} />
                )}
                <span className={cn(
                  "text-sm",
                  feelsLikeDelta < 0 ? "text-primary" : deltaWarmClass,
                )}>
                  {Math.abs(feelsLikeDelta)}° {feelsLikeDelta < 0 ? 'cooler' : 'warmer'}
                </span>
              </div>
            )}
            {feelsLike != null && feelsLikeDelta === 0 && (
              <p className={cn("text-sm", deltaSameClass)}>Same as actual</p>
            )}
          </CardContent>
        </Card>

        {/* Humidity */}
        <Card className={METRIC_CARD}>
          <MetricInfoTooltip metricId="humidity" />
          <CardHeader className="metric-heading p-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Droplets size={17} className="shrink-0 text-primary" />
              Humidity
            </CardTitle>
          </CardHeader>
          <CardContent className="metric-reading p-0">
            <p className={cn("metric-value font-bold tabular-nums tracking-tight", themeClasses.text)}>
              {humidityValue != null ? `${humidityValue}%` : 'N/A'}
            </p>
            {humidityValue != null && <Progress
              aria-label="Humidity"
              value={humidityValue}
              className="metric-scale rounded-none"
              indicatorColor={humiditySeverity.bgColor}
            />}
            <Badge
              variant="outline"
              className="border-0 px-2 text-xs"
              style={{ color: severityText(humiditySeverity.textColor), backgroundColor: `${humiditySeverity.bgColor}20` }}
            >
              {humiditySeverity.label}
            </Badge>
          </CardContent>
        </Card>

        {/* Pressure */}
        <Card className={METRIC_CARD}>
          <MetricInfoTooltip metricId="pressure" />
          <CardHeader className="metric-heading p-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Gauge size={17} className="shrink-0 text-primary" />
              Pressure
            </CardTitle>
          </CardHeader>
          <CardContent className="metric-reading p-0">
            <p className={cn("metric-value font-bold tabular-nums tracking-tight", themeClasses.text)}>
              {hasPressure ? weather.pressure : 'N/A'}
            </p>
            <Badge
              variant="outline"
              className="border-0 px-2 text-xs"
              style={{ color: severityText(pressureCategory.textColor), backgroundColor: `${pressureCategory.bgColor}20` }}
            >
              {pressureCategory.label}
            </Badge>
          </CardContent>
        </Card>

        {/* Wind */}
        <Card className={METRIC_CARD}>
          <MetricInfoTooltip metricId="wind" />
          <CardHeader className="metric-heading p-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Wind size={17} className="shrink-0 text-primary" />
              Wind
            </CardTitle>
          </CardHeader>
          <CardContent className="metric-reading p-0">
            <p className={cn("metric-value font-bold tabular-nums tracking-tight", themeClasses.text)}>
              {windValue ?? 'N/A'} <span className="text-lg">{windUnit}</span>
            </p>
            {windDeg != null && <WindCompass degrees={windDeg} />}
            <span className={cn("text-sm", themeClasses.secondaryText)}>
              {windDeg != null ? 'From ' : ''}{weather?.wind?.direction || 'N/A'}
            </span>
            {weather.wind?.gust != null && Number.isFinite(weather.wind.gust) && (
              <p className={cn("text-xs mt-1", themeClasses.secondaryText)}>
                Gusts {weather.wind.gust} {windUnit}
              </p>
            )}
            <Badge
              variant="outline"
              className="border-0 px-2 text-xs"
              style={{ color: severityText(windSeverity.textColor), backgroundColor: `${windSeverity.bgColor}20` }}
            >
              {windSeverity.label}
            </Badge>
          </CardContent>
        </Card>

        {/* Precipitation */}
        <Card className={METRIC_CARD}>
          <MetricInfoTooltip metricId="precipitation" />
          <CardHeader className="metric-heading p-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <CloudRain size={17} className="shrink-0 text-primary" />
              Precipitation
            </CardTitle>
          </CardHeader>
          <CardContent className="metric-reading p-0">
            <p className={cn("metric-value font-bold tabular-nums tracking-tight", themeClasses.text)}>
              {precipitationTotal != null
                ? `${precipitationTotal.toFixed(2)}"`
                : 'N/A'}
            </p>
            <p className="text-sm text-muted-foreground">24h total</p>
          </CardContent>
        </Card>

        {/* Visibility */}
        <Card className={METRIC_CARD}>
          <MetricInfoTooltip metricId="visibility" />
          <CardHeader className="metric-heading p-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Eye size={17} className="shrink-0 text-primary" />
              Visibility
            </CardTitle>
          </CardHeader>
          <CardContent className="metric-reading p-0">
            <p className={cn("metric-value font-bold tabular-nums tracking-tight", themeClasses.text)}>
              {visibilitySeverity
                ? <>{visibilityMi}<span className="text-lg ml-1">mi</span></>
                : 'N/A'}
            </p>
            <Badge
              variant="outline"
              className="border-0 px-2 text-xs"
              style={visibilitySeverity ? { color: severityText(visibilitySeverity.textColor), backgroundColor: `${visibilitySeverity.bgColor}20` } : undefined}
            >
              {visibilitySeverity?.label ?? 'Unavailable'}
            </Badge>
          </CardContent>
        </Card>

        {/* Pollen */}
        <Card className={METRIC_CARD}>
          <MetricInfoTooltip metricId="pollen" />
          <CardHeader className="metric-heading p-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Leaf size={17} className="shrink-0 text-primary" />
              Pollen
            </CardTitle>
          </CardHeader>
          <CardContent className="metric-reading p-0">
            {weather.environmentPending ? <span className="text-sm">Loading pollen…</span> : <PollenDisplay
              pollen={weather.pollen}
              theme={(theme || DEFAULT_THEME) as ThemeType}
              minimal={true}
              className="metric-pollen w-full border-none shadow-none p-0 bg-transparent"
            />}
          </CardContent>
        </Card>

    </div>
  </section>
}
