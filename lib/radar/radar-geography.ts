import countyTiles from './county-tiles.json'

export const HIGHWAY_WIDTH = 1.75

// Shared between the local OpenLayers view and the curved overview.
export const RADAR_MAP = {
  land: '#eeeee6', water: '#abcddd', park: '#dae6d1', highway: '#cf924a', primary: '#c5ad8b',
  border: '#65606e', state: '#283655', county: '#4b4459', label: '#10283e',
  pin: '#1d4ed8', pinRing: '#0f172a',
} as const

export const COUNTY_OVERVIEW = '/maps/counties-2025/overview-{x}-{y}.pbf'
export const COUNTY_ATTRIBUTION = 'Counties: U.S. Census Bureau (2025)'

const countyCoverage = new Set(countyTiles)

export function countyTileUrl([zoom, x, y]: number[]): string | undefined {
  const name = x + '-' + y
  return zoom === 5 && countyCoverage.has(name) ? '/maps/counties-2025/' + name + '.pbf' : undefined
}

// The dataset revision rotates. Accept only the expected HTTPS XYZ template.
export function planetTemplate(metadata: unknown): string {
  const tiles = (metadata as { tiles?: unknown } | null)?.tiles
  const url: unknown = Array.isArray(tiles) ? tiles[0] : null
  if (typeof url !== 'string' || !/^https:\/\/tiles\.openfreemap\.org\/planet\/[\w-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(url)) {
    throw new Error('Unexpected map tile template')
  }
  return url
}

export function placeSize(kind: string, rank: number, zoom: number): number | null {
  if (kind === 'country' && zoom < 5) return 16
  if (kind === 'state' && zoom >= 4 && zoom < 8) return 13
  if (kind === 'city' && zoom >= (rank <= 4 ? 4 : 6)) return rank <= 6 ? 17 : 15
  if (kind === 'town' && zoom >= (rank <= 12 ? 8 : 9)) return 14
  if (zoom >= 10 && (kind === 'village' || kind === 'suburb')) return 13
  if (zoom >= 11 && (kind === 'neighbourhood' || kind === 'hamlet')) return 12
  return null
}

export function roadNumber(network: string, ref: string): string | null {
  if (!/^[A-Za-z0-9 -]{1,7}$/.test(ref)) return null
  if (network === 'us-interstate') return 'I-' + ref
  if (network === 'us-highway') return 'US ' + ref
  return ref
}

const roads = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'])
const numberedRoads = new Set(['motorway', 'trunk', 'primary'])

/** Conservative union of the basemap styles at all zooms and densities. */
export function usesRadarFeature(properties: Record<string, unknown>): boolean {
  const kind = properties.class
  switch (properties.layer) {
    case 'waterway': return kind === 'river'
    case 'landcover': return kind === 'wood' || kind === 'grass'
    case 'boundary': return !properties.maritime && Number(properties.admin_level) <= 4
    case 'transportation': return typeof kind === 'string' && roads.has(kind)
    case 'transportation_name':
      return typeof kind === 'string' && numberedRoads.has(kind) &&
        properties.subclass !== 'junction' && Boolean(properties.ref)
    default: return true
  }
}

// The map styles only read these tags. Avoid cloning all localized names,
// identifiers and source data from the worker for every feature.
const STYLE_FIELDS = ['layer', 'class', 'subclass', 'name', 'name:en', 'rank', 'network', 'ref', 'admin_level', 'maritime']

export function radarStyleProperties(properties: Record<string, unknown>): Record<string, unknown> {
  const tags: Record<string, unknown> = {}
  for (const field of STYLE_FIELDS) {
    if (properties[field] !== undefined) tags[field] = properties[field]
  }
  return tags
}
