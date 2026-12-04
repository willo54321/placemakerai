import { describe, expect, it } from 'vitest'
import {
  MAX_LAYER_FEATURES,
  ToolError,
  boundary,
  choice,
  email,
  emailList,
  flag,
  location,
  nullableText,
  number,
  onlyKeys,
  requiredText,
  text,
} from './args'

const SQUARE = {
  type: 'Polygon',
  coordinates: [[[-0.2, 50.8], [-0.1, 50.8], [-0.1, 50.9], [-0.2, 50.9], [-0.2, 50.8]]],
}

describe('reading arguments', () => {
  it('refuses arguments a tool does not have', () => {
    expect(() => onlyKeys({ project_id: 'a', delete: true }, 'get_project', ['project_id'])).toThrow(ToolError)
    expect(() => onlyKeys({ project_id: 'a' }, 'get_project', ['project_id'])).not.toThrow()
  })

  it('trims text and holds it to its limit', () => {
    expect(text({ name: '  Mill Lane  ' }, 'name', 20)).toBe('Mill Lane')
    expect(text({}, 'name', 20)).toBeUndefined()
    expect(() => text({ name: 7 }, 'name', 20)).toThrow(ToolError)
    expect(() => text({ name: 'x'.repeat(21) }, 'name', 20)).toThrow(/too long/)
    expect(() => requiredText({ name: '   ' }, 'name', 20)).toThrow(/required/)
  })

  it('clears a value given null or nothing', () => {
    expect(nullableText({ description: null }, 'description', 50)).toBeNull()
    expect(nullableText({ description: ' ' }, 'description', 50)).toBeNull()
    expect(nullableText({ description: 'Homes' }, 'description', 50)).toBe('Homes')
    expect(nullableText({}, 'description', 50)).toBeUndefined()
  })

  it('takes true and false only for a switch', () => {
    expect(flag({ on: false }, 'on')).toBe(false)
    expect(flag({}, 'on')).toBeUndefined()
    for (const value of ['true', 1, null]) expect(() => flag({ on: value }, 'on')).toThrow(ToolError)
  })

  it('holds numbers to their range', () => {
    expect(number({ zoom: 14 }, 'zoom', { min: 1, max: 20, integer: true })).toBe(14)
    expect(() => number({ zoom: 14.5 }, 'zoom', { min: 1, max: 20, integer: true })).toThrow(/whole number/)
    expect(() => number({ zoom: 21 }, 'zoom', { min: 1, max: 20 })).toThrow(/between 1 and 20/)
    for (const value of ['14', NaN, Infinity]) expect(() => number({ zoom: value }, 'zoom', { min: 1, max: 20 })).toThrow(ToolError)
  })

  it('takes only the listed choices', () => {
    expect(choice({ role: 'CLIENT' }, 'role', ['ADMIN', 'CLIENT'] as const)).toBe('CLIENT')
    expect(() => choice({ role: 'SUPER_ADMIN' }, 'role', ['ADMIN', 'CLIENT'] as const)).toThrow(/ADMIN, CLIENT/)
  })

  it('reads email addresses', () => {
    expect(email({ email: ' Info@Example.co.uk ' }, 'email')).toBe('info@example.co.uk')
    for (const value of ['info', 'info@', 'a b@example.com', '']) expect(() => email({ email: value }, 'email')).toThrow(ToolError)
  })

  it('reads a list of addresses as an array or one string, without repeats', () => {
    expect(emailList({ to: ['a@example.com', 'A@example.com', ' b@example.com'] }, 'to', 5)).toEqual(['a@example.com', 'b@example.com'])
    expect(emailList({ to: 'a@example.com, b@example.com;c@example.com' }, 'to', 5)).toEqual(['a@example.com', 'b@example.com', 'c@example.com'])
    expect(emailList({ to: [] }, 'to', 5)).toEqual([])
    expect(emailList({}, 'to', 5)).toBeUndefined()
    expect(() => emailList({ to: ['a@example.com', 'nope'] }, 'to', 5)).toThrow(/"nope"/)
    expect(() => emailList({ to: ['a@example.com', 'b@example.com'] }, 'to', 1)).toThrow(/up to 1/)
    expect(() => emailList({ to: 5 }, 'to', 5)).toThrow(ToolError)
  })
})

describe('where a project is', () => {
  it('takes a postcode or a point, never both and never half a point', () => {
    expect(location({})).toEqual({ kind: 'none' })
    expect(location({ postcode: ' bn1 8ta ' })).toEqual({ kind: 'postcode', postcode: 'bn1 8ta' })
    expect(location({ latitude: 50.86, longitude: -0.15 })).toEqual({ kind: 'point', latitude: 50.86, longitude: -0.15 })
    expect(() => location({ postcode: 'BN1 8TA', latitude: 50.86, longitude: -0.15 })).toThrow(/not both/)
    expect(() => location({ latitude: 50.86 })).toThrow(/together/)
    expect(() => location({ postcode: 'BN1' })).toThrow(/full UK postcode/)
    expect(() => location({ latitude: 150, longitude: 0 })).toThrow(/between -90 and 90/)
  })
})

describe('boundaries', () => {
  it('accepts a geometry, a feature, a collection, or any of them as JSON text', () => {
    const feature = { type: 'Feature', properties: { name: 'Site' }, geometry: SQUARE }
    const collection = { type: 'FeatureCollection', features: [feature] }
    for (const input of [SQUARE, feature, collection, JSON.stringify(collection)]) {
      const result = boundary(input)
      expect(result.geojson.type).toBe('FeatureCollection')
      expect(result.geojson.features).toHaveLength(1)
      expect(result.geojson.features[0].geometry).toEqual(SQUARE)
    }
    expect(boundary(feature).geojson.features[0].properties).toEqual({ name: 'Site' })
    expect(boundary(SQUARE).geojson.features[0].properties).toEqual({})
  })

  it('finds the middle of everything in it', () => {
    const { centre } = boundary({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: null, geometry: { type: 'Point', coordinates: [-1, 50] } },
        { type: 'Feature', properties: null, geometry: { type: 'LineString', coordinates: [[1, 52], [0, 51]] } },
      ],
    })
    expect(centre).toEqual({ latitude: 51, longitude: 0 })
  })

  it('refuses national grid coordinates, which would draw in the wrong place', () => {
    const grid = { type: 'Polygon', coordinates: [[[530000, 108000], [530100, 108000], [530100, 108100], [530000, 108000]]] }
    expect(() => boundary(grid)).toThrow(/British National Grid/)
  })

  it('refuses what will not draw', () => {
    const bad: unknown[] = [
      'not json',
      [SQUARE],
      null,
      { type: 'FeatureCollection' },
      { type: 'FeatureCollection', features: [] },
      { type: 'FeatureCollection', features: [SQUARE] },
      { type: 'Feature', properties: {}, geometry: null },
      { type: 'GeometryCollection', geometries: [SQUARE] },
      { type: 'Polygon', coordinates: [] },
      { type: 'Point', coordinates: ['-0.1', '50.8'] },
      { type: 'Point', coordinates: [-0.1] },
    ]
    for (const input of bad) expect(() => boundary(input), JSON.stringify(input)).toThrow(ToolError)
  })

  it('refuses more features than a map layer can hold', () => {
    const point = { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 51] } }
    const features = Array.from({ length: MAX_LAYER_FEATURES + 1 }, () => point)
    expect(() => boundary({ type: 'FeatureCollection', features })).toThrow(/over the limit/)
  })
})
