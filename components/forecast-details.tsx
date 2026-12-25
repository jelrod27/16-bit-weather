import { Droplet, Droplets, Wind, Sun, Gauge, Sunrise, Sunset, Info } from "lucide-react"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { ReactElement } from "react"
import type { ThemeType } from "@/lib/theme-config"
import type { ForecastDay } from "@/lib/types"

interface ForecastDetailsProps {
  forecast: ForecastDay[];
  tempUnit?: string;
  theme?: ThemeType; // Kept for api compatibility
  selectedDay: number | null;
}

export default function ForecastDetails({
  forecast,
  selectedDay,
  tempUnit = '°F'
}: ForecastDetailsProps): ReactElement | null {
  const day = selectedDay === null ? undefined : forecast[selectedDay]
  if (!day) return null

  return (
    <section aria-label={`Detailed forecast for ${day.day}`} className="pb-2 pt-3 tabular-nums lg:pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="text-base font-bold text-foreground lg:text-lg">{day.day}</h3>
          <p className="text-sm text-muted-foreground first-letter:uppercase">{day.description}</p>
        </div>
        <p className="flex gap-3 text-sm">
          <span>Low <strong>{Math.round(day.lowTemp)}{tempUnit}</strong></span>
          <span>High <strong>{Math.round(day.highTemp)}{tempUnit}</strong></span>
        </p>
      </div>
      <DetailedWeatherInfo windUnit={tempUnit === '°C' ? 'km/h' : 'mph'} forecastDay={day} />
    </section>
  )
}

function DetailedWeatherInfo({ forecastDay, windUnit }: {
  forecastDay: ForecastDay;
  windUnit: string;
}): ReactElement {
  const dayDetails = forecastDay.details;

  const weatherMetrics: { icon: ReactElement; label: string; value?: string; tooltip?: string }[] = [
    {
      icon: <Droplet className="w-4 h-4" />,
      label: "Precipitation chance",
      value: dayDetails?.precipitationChance != null ? `${dayDetails.precipitationChance}%` : undefined
    },
    {
      icon: <Wind className="w-4 h-4" />,
      label: "Wind",
      value: dayDetails?.windSpeed != null ?
        `${dayDetails.windSpeed} ${windUnit} ${dayDetails.windDirection || ''}`.trimEnd() :
        undefined
    },
    {
      icon: <Sun className="w-4 h-4" />,
      label: "UV index",
      value: dayDetails?.uvIndex?.toString()
    }
  ];

  // Solar events belong to the selected forecast day.
  if (forecastDay.sunrise || forecastDay.sunset) {
    weatherMetrics.push(
      {
        icon: <Sunrise className="w-4 h-4" />,
        label: "Sunrise",
        value: forecastDay.sunrise || undefined
      },
      {
        icon: <Sunset className="w-4 h-4" />,
        label: "Sunset",
        value: forecastDay.sunset || undefined
      }
    );
  }

  weatherMetrics.push(
    {
      icon: <Droplets className="w-4 h-4" />,
      label: "Avg. humidity",
      value: dayDetails?.humidity != null ? `${dayDetails.humidity}%` : undefined,
      tooltip: "Mean relative humidity for this local day, measured two metres above the ground. A higher percentage means the air is closer to saturation."
    },
    {
      icon: <Gauge className="w-4 h-4" />,
      label: "Avg. pressure",
      value: dayDetails?.pressure || undefined,
      tooltip: "Mean atmospheric pressure at ground level for this local day. Higher elevations normally have lower surface pressure."
    },
  )

  return (
    <TooltipProvider>
      <dl className="daily-readings grid grid-cols-2 gap-y-3 border-t border-[var(--border-subtle)] pt-3 sm:grid-cols-4 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
        {weatherMetrics.map(({ label, value, icon, tooltip }) => (
          <div key={label} className="min-w-0">
            <dt className="flex items-center gap-1 text-xs text-muted-foreground">
              <span aria-hidden="true" className="shrink-0 text-primary">{icon}</span>
              {label}
              {tooltip && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" aria-label={`About ${label.toLowerCase()}`} className="-my-3.5 -mx-3 grid size-11 shrink-0 place-items-center rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
                      <Info className="size-3.5" aria-hidden="true" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[min(20rem,90vw)] text-xs" collisionPadding={12}>
                    <p>{tooltip}</p>
                  </TooltipContent>
                </Tooltip>
              )}
            </dt>
            <dd className={value ? "mt-1 text-base font-semibold text-foreground [overflow-wrap:anywhere]" : "mt-1 text-sm leading-6 text-muted-foreground"}>
              {value ?? "Unavailable"}
            </dd>
          </div>
        ))}
      </dl>
    </TooltipProvider>
  )
}
