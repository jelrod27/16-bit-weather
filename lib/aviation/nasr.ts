import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

interface NasrIndex {
  cycle: string
  fixes: Record<string, [number, number]>
  airports: Record<string, [number, number, string, string, string]>
  airways: Record<string, string[][]>
}

export interface RouteFix {
  name: string
  lat: number
  lon: number
}

interface NasrAirport {
  icao: string
  lat: number
  lon: number
}

export interface RouteGeometry {
  cycle: string
  originAirport: NasrAirport | null
  destinationAirport: NasrAirport | null
  /** A null breaks the line at an unresolved fix, airway or procedure. */
  fixes: (RouteFix | null)[]
  unresolved: string[]
}

let index: Promise<NasrIndex> | undefined

function loadIndex(): Promise<NasrIndex> {
  index ??= readFile(join(process.cwd(), 'data/aviation/nasr.json.gz'))
    .then(bytes => JSON.parse(gunzipSync(bytes).toString('utf8')) as NasrIndex)
    .catch(error => {
      index = undefined
      throw error
    })
  return index
}

export async function findNasrAirport(code: string) {
  const { airports } = await loadIndex()
  const icao = code.length === 3
    ? Object.keys(airports).find(id => airports[id][2] === code)
    : code
  if (!icao || !airports[icao]) return null
  const [lat, lon, , name, city] = airports[icao]
  return { icao, lat, lon, name, city }
}

// Some airway IDs are used for separate routes in Hawaii and the mainland.
// Expand only a unique sequence containing both named entry and exit points.
function airwayInterior(routes: string[][], from: string, to: string): string[] | null {
  const matches: string[][] = []
  for (const route of routes) {
    const a = route.indexOf(from)
    const b = route.indexOf(to)
    if (a < 0 || b < 0 || a === b || a !== route.lastIndexOf(from) || b !== route.lastIndexOf(to)) continue
    matches.push(a < b ? route.slice(a + 1, b) : route.slice(b + 1, a).reverse())
  }
  return matches.length === 1 ? matches[0] : null
}

export async function resolveNasrRoute(origin: string, destination: string, text: string): Promise<RouteGeometry> {
  const db = await loadIndex()
  const airport = (icao: string): NasrAirport | null => {
    const coords = db.airports[icao]
    return coords ? { icao, lat: coords[0], lon: coords[1] } : null
  }
  const fixes: RouteGeometry['fixes'] = []
  const unresolved = new Set<string>()
  const tokens = text.toUpperCase().split(/[.\s]+/).filter(Boolean)
  if (tokens[0] === origin || tokens[0] === db.airports[origin]?.[2]) tokens.shift()
  // Filed routes can append a four-digit time to the destination (KORD/0341).
  // Only strip the terminal airport, preserving any unknown en-route suffixes.
  const last = tokens.at(-1)?.replace(/\/\d{4}$/, '')
  if (last && (last === destination || last === db.airports[destination]?.[2])) tokens.pop()

  const add = (name: string) => {
    const coords = db.fixes[name]
    if (coords) {
      fixes.push({ name, lat: coords[0], lon: coords[1] })
    } else {
      unresolved.add(name)
      if (fixes.at(-1) !== null) fixes.push(null)
    }
  }
  for (const [i, token] of tokens.entries()) {
    if (token === 'DCT') continue
    const routes = db.airways[token]
    const inside = routes && airwayInterior(routes, tokens[i - 1], tokens[i + 1])
    if (inside) inside.forEach(add)
    else add(token)
    if (fixes.length > 512) {
      // Keep the textual filing, but never draw a truncated path.
      fixes.splice(0, fixes.length, null)
      unresolved.add('Route too long')
      break
    }
  }
  return {
    cycle: db.cycle, originAirport: airport(origin), destinationAirport: airport(destination),
    fixes, unresolved: [...unresolved],
  }
}
