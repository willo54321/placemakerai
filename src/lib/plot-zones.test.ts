import { describe, it, expect } from 'vitest'
import { plotZone } from './plot-zones'

const feature = (geometry: unknown, properties: Record<string, unknown> = {}) => ({ type: 'Feature', properties, geometry })
const square = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }
const layer = (geojson: unknown, style: unknown = {}) => plotZone({ id: 'l1', name: 'Housing', geojson, style })

describe('plotZone', () => {
  it('carries every feature of a layer, with the first one\'s notes', () => {
    const zone = layer({ type: 'FeatureCollection', features: [feature(square, { blurb: 'Up to 120 homes', status: 'Phase 1' }), feature(square)] }, { fillColor: '#88AA44', strokeColor: '#335511', fillOpacity: 0.4, strokeWidth: 1.5 })
    expect(zone).toMatchObject({ id: 'l1', name: 'Housing', blurb: 'Up to 120 homes', status: 'Phase 1', color: '#88AA44', strokeColor: '#335511', fillOpacity: 0.4, strokeWidth: 1.5, kind: 'polygon', lineStyle: 'solid' })
    expect(zone.geometries).toHaveLength(2)
  })

  it('reads the kind of layer from its geometry', () => {
    expect(layer(feature({ type: 'LineString', coordinates: [[0, 0], [1, 1]] }), { lineStyle: 'dotted' })).toMatchObject({ kind: 'line', lineStyle: 'dotted' })
    expect(layer({ type: 'FeatureCollection', features: [feature({ type: 'Point', coordinates: [0, 0] })] }).kind).toBe('point')
  })

  it('accepts only its own icons and safe symbol images', () => {
    expect(layer(feature(square), { icon: 'not-an-icon', iconImage: 'javascript:alert(1)', iconScale: 9 })).toMatchObject({ icon: null, iconImage: null, iconScale: 2 })
    expect(layer(feature(square), { iconImage: 'https://example.com/a.png', iconScale: 0.1 })).toMatchObject({ iconImage: 'https://example.com/a.png', iconScale: 0.4 })
    expect(layer(feature(square), { iconImage: 'data:image/svg+xml;base64,AAAA' }).iconImage).toBeNull()
  })

  it('makes an empty zone of a layer with nothing in it', () => {
    expect(layer(null)).toMatchObject({ geometry: null, geometries: [], color: '#0E7C86', kind: 'polygon' })
  })
})
