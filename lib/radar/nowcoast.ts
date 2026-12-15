import { XMLParser } from 'fast-xml-parser'
import { SERVICES, type ObservationLayer } from './observation-time'

const PRODUCT_NAMES = {
  satellite: 'goes_longwave_imagery',
  lightning: 'ldn_lightning_strike_density',
  radar: 'conus_base_reflectivity_mosaic',
}

interface Layer {
  Name?: string
  Title?: string
  Layer?: Layer | Layer[]
  Dimension?: Dimension | Dimension[]
  Extent?: Dimension | Dimension[]
}

interface Dimension { '@_name': string; '#text': string }

function list<T>(items: T | T[] | undefined): T[] {
  return items == null ? [] : Array.isArray(items) ? items : [items]
}

// Request only advertised timestamps. Intervals without a discrete step cannot
// establish that a scan exists and must never fall back to the latest image.
function expandTimes(raw: string): number[] {
  const times = new Set<number>()
  for (const token of raw.split(',')) {
    const [start, end, period] = token.trim().split('/')
    const first = Date.parse(start)
    if (!Number.isFinite(first)) continue
    if (!end) { times.add(first); continue }
    const step = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(period)
    if (!step) continue
    const ms = (Number(step[1] ?? 0) * 3600 + Number(step[2] ?? 0) * 60 + Number(step[3] ?? 0)) * 1000
    const last = Date.parse(end)
    if (!Number.isFinite(last) || ms < 1000) continue
    const count = Math.floor((last - first) / ms)
    for (let i = Math.max(0, count - 179); i <= count; i++) times.add(first + i * ms)
  }
  return [...times].sort((a, b) => a - b).slice(-180)
}

export function readObservationLayers(xml: string, kind: keyof typeof SERVICES): ObservationLayer[] {
  if (xml.length > 4_000_000) throw new Error('Oversize WMS response')
  const parsed = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, processEntities: false }).parse(xml)
  const root = parsed.WMS_Capabilities ?? parsed.WMT_MS_Capabilities
  const results: ObservationLayer[] = []
  const visit = (layer: Layer, inherited: number[] = []): void => {
    const name = layer.Name ?? ''
    const title = layer.Title ?? ''
    const dim = [...list(layer.Extent), ...list(layer.Dimension)].find(item => item['@_name'] === 'time' && item['#text'])
    const times = dim ? expandTimes(dim['#text']) : inherited
    if (name.split(':').at(-1) === PRODUCT_NAMES[kind] && /^[\w:.-]{1,180}$/.test(name) && times.length) results.push({ name, title, times })
    for (const child of list(layer.Layer)) visit(child, times)
  }
  for (const layer of list<Layer>(root?.Capability?.Layer)) visit(layer)
  return results
}

export async function observationCatalog(kind: keyof typeof SERVICES): Promise<ObservationLayer[]> {
  const response = await fetch(SERVICES[kind] + '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities', {
    signal: AbortSignal.timeout(8000), next: { revalidate: 120 },
  })
  if (!response.ok) throw new Error('nowCOAST catalog unavailable')
  return readObservationLayers(await response.text(), kind)
}
