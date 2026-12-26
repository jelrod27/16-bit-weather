import { existsSync } from 'node:fs'
import countyTiles from '@/lib/radar/county-tiles.json'
import { HIGHWAY_WIDTH, countyTileUrl, placeSize, planetTemplate, roadNumber, radarStyleProperties, usesRadarFeature } from '@/lib/radar/radar-geography'
import { DEFAULT_RADAR_LAYERS, parseRadarUrlState, serializeRadarUrlParams } from '@/lib/radar/radar-url-state'

describe('radar geography', () => {
  it('accepts a rotating revision on the expected tile host only', () => {
    const template = 'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf'
    expect(planetTemplate({ tiles: [template] })).toBe(template)
    for (const bad of [null, {}, { tiles: [template.replace('.org', '.org.example')] }, { tiles: [template + '?extra'] }]) {
      expect(() => planetTemplate(bad)).toThrow()
    }
  })
  it('ships all indexed regional tiles and skips locations outside the coverage', () => {
    expect(countyTileUrl([5, 5, 12])).toContain('5-12.pbf')
    expect(countyTileUrl([5, 16, 16])).toBeUndefined()
    for (const tile of countyTiles) {
      expect(existsSync('public' + countyTileUrl([5, ...tile.split('-').map(Number)]))).toBe(true)
    }
  })
  it('shows cities before suburbs, then local communities', () => {
    expect(placeSize('city', 3, 7)).toBe(17)
    expect(placeSize('town', 11, 7)).toBeNull()
    expect(placeSize('town', 11, 9)).toBe(14)
    expect(placeSize('village', 12, 10)).toBe(13)
    expect(roadNumber('us-interstate', '680')).toBe('I-680')
    expect(roadNumber('us-highway', '101')).toBe('US 101')
    expect(roadNumber('us-interstate', '680;580')).toBeNull()
  })
  it('uses 30% thinner highways and preserves only valid map options', () => {
    expect(HIGHWAY_WIDTH).toBe(2.5 * 0.7)
    const state = parseRadarUrlState(new URLSearchParams('states=0&basemap=dark&density=-1&size=1&outline=1&zoom=16'))
    const params = serializeRadarUrlParams({ ...state, frameIndex: 0, frameCount: 1 })
    expect(parseRadarUrlState(params).tilePreferences).toEqual(state.tilePreferences)
    expect(params.get('zoom')).toBe('16')
    expect(parseRadarUrlState(new URLSearchParams('density=999&size=bad&basemap=other')).tilePreferences)
      .toEqual(parseRadarUrlState(new URLSearchParams()).tilePreferences)
  })
  it('shares independent map settings with the weather preset', () => {
    const tilePreferences = parseRadarUrlState(new URLSearchParams('counties=0&detail=0')).tilePreferences
    const params = serializeRadarUrlParams({ layers: DEFAULT_RADAR_LAYERS, tilePreferences, frameIndex: 0, frameCount: 1, zoom: 9 })
    expect(params.get('counties')).toBe('0')
    expect(params.get('detail')).toBe('0')
    expect(params.get('layers')).toBeNull()
  })
})

it('retains basemap features needed after zoom or theme changes and skips unused geometry', () => {
  for (const kind of ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']) {
    expect(usesRadarFeature({ layer: 'transportation', class: kind })).toBe(true)
  }
  expect(usesRadarFeature({ layer: 'transportation_name', class: 'motorway', ref: '80' })).toBe(true)
  expect(usesRadarFeature({ layer: 'boundary', admin_level: '4' })).toBe(true)
  expect(usesRadarFeature({ layer: 'waterway', class: 'river' })).toBe(true)
  expect(usesRadarFeature({ layer: 'place', class: 'hamlet' })).toBe(true)
  expect(usesRadarFeature({ layer: 'boundary', admin_level: 6 })).toBe(false)
  expect(usesRadarFeature({ layer: 'transportation', class: 'rail' })).toBe(false)
  expect(usesRadarFeature({ layer: 'transportation_name', class: 'minor' })).toBe(false)
})

it('transfers only the properties used when styling mobile vector tiles', () => {
  const place = { layer: 'place', class: 'town', name: 'Roma', 'name:en': 'Rome', rank: 4 }
  const road = { layer: 'transportation_name', class: 'trunk', network: 'us-highway', ref: '40' }
  const state = { layer: 'boundary', admin_level: 4, maritime: 0 }
  for (const properties of [place, road, state]) {
    expect(radarStyleProperties({ ...properties, 'name:fr': 'unused', wikidata: 'unused' })).toEqual(properties)
  }
})
