import { describe, it, expect } from 'vitest'
import { normaliseImportedGeojson, looksUnprojected, GEO_MAX_PAYLOAD_BYTES } from './geo-import'

const poly = (ring: number[][]) => ({ type: 'Polygon', coordinates: [ring] })
const wgs = [[-0.5, 51.5], [-0.49, 51.5], [-0.49, 51.51], [-0.5, 51.5]]
const bng = [[560000, 180000], [560100, 180000], [560100, 180100], [560000, 180000]]

describe('normaliseImportedGeojson', () => {
  it('passes a FeatureCollection through', () => {
    const r = normaliseImportedGeojson({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: poly(wgs) }] })
    expect('geojson' in r && r.geojson.features).toHaveLength(1)
  })

  it('wraps a single Feature', () => {
    const r = normaliseImportedGeojson({ type: 'Feature', geometry: poly(wgs) })
    expect('geojson' in r && r.geojson.type).toBe('FeatureCollection')
  })

  it('wraps a bare geometry, which the API would otherwise reject', () => {
    const r = normaliseImportedGeojson(poly(wgs))
    expect('geojson' in r && r.geojson.features).toHaveLength(1)
  })

  it('expands a GeometryCollection into features', () => {
    const r = normaliseImportedGeojson({ type: 'GeometryCollection', geometries: [poly(wgs), poly(wgs)] })
    expect('geojson' in r && r.geojson.features).toHaveLength(2)
  })

  it('flattens the array of FeatureCollections shpjs returns for a multi-layer shapefile', () => {
    const fc = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: poly(wgs) }] }
    const r = normaliseImportedGeojson([fc, fc, fc])
    expect('geojson' in r && r.geojson.features).toHaveLength(3)
  })

  it('names the unsupported type instead of failing later', () => {
    const r = normaliseImportedGeojson({ type: 'Banana' })
    expect('error' in r && r.error).toContain('Banana')
  })

  it('rejects an empty feature collection rather than creating a blank layer', () => {
    expect(normaliseImportedGeojson({ type: 'FeatureCollection', features: [] })).toHaveProperty('error')
    expect(normaliseImportedGeojson([])).toHaveProperty('error')
  })

  it('rejects non-GeoJSON', () => {
    expect(normaliseImportedGeojson(null)).toHaveProperty('error')
    expect(normaliseImportedGeojson({ hello: 'world' })).toHaveProperty('error')
  })
})

describe('looksUnprojected', () => {
  it('accepts lon/lat', () => {
    expect(looksUnprojected({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: poly(wgs) }] })).toBe(false)
  })

  it('flags British National Grid eastings/northings that would draw off-world', () => {
    expect(looksUnprojected({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: poly(bng) }] })).toBe(true)
  })

  it('says nothing about an empty collection', () => {
    expect(looksUnprojected({ type: 'FeatureCollection', features: [] })).toBe(false)
  })
})

describe('payload ceiling', () => {
  it('stays under the 4.5MB serverless request-body limit', () => {
    expect(GEO_MAX_PAYLOAD_BYTES).toBeLessThan(4.5 * 1024 * 1024)
  })
})
