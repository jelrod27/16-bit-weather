import type { FeatureLike } from 'ol/Feature'
import { Fill, Stroke, Circle as CircleStyle } from 'ol/style'
import { Style } from 'ol/style'
import { RADAR_MAP } from '@/lib/radar/radar-geography'

export function alertStyle(feature: FeatureLike, part: 'fill' | 'outline'): Style {
  const severity = String(feature.get('severity') ?? 'Minor')
  const color = severity === 'Extreme'
    ? '#dc2626'
    : severity === 'Severe'
      ? '#ea580c'
      : severity === 'Moderate'
        ? '#ca8a04'
        : '#2563eb'

  return part === 'fill'
    ? new Style({ fill: new Fill({ color: `${color}33` }) })
    : new Style({ stroke: new Stroke({ color, width: 2 }) })
}

export function spcStyle(feature: FeatureLike, part: 'fill' | 'outline'): Style {
  const fill = String(feature.get('fill') ?? '#facc15')
  const stroke = String(feature.get('stroke') ?? '#fef08a')
  return part === 'fill'
    ? new Style({ fill: new Fill({ color: `${fill}66` }) })
    : new Style({ stroke: new Stroke({ color: stroke, width: 2 }) })
}

export function stormReportStyle(feature: FeatureLike): Style {
  const category = String(feature.get('category') ?? '')
  const color = category === 'tornado' ? '#ef4444' : category === 'hail' ? '#a855f7' : '#38bdf8'
  return new Style({
    image: new CircleStyle({
      radius: 6,
      fill: new Fill({ color: `${color}dd` }),
      stroke: new Stroke({ color: '#020617', width: 1 }),
    }),
  })
}

export const selectedLocationStyle: Style[] = [
  new Style({
    image: new CircleStyle({
      radius: 7,
      fill: new Fill({ color: 'rgba(255, 255, 255, 0.96)' }),
      stroke: new Stroke({ color: RADAR_MAP.pinRing, width: 2.5 }),
    }),
  }),
  new Style({
    image: new CircleStyle({
      radius: 3,
      declutterMode: 'none',
      fill: new Fill({ color: RADAR_MAP.pin }),
    }),
  }),
]
