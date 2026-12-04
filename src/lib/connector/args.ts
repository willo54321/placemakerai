// Reading and checking what Claude passes to a connector tool. Pure, with
// relative imports only, so vitest can load it.

/**
 * A failure Claude should be told about in words — a bad argument, a project
 * it may not touch, a mailbox that wouldn't sign in. Anything else thrown by a
 * tool is a bug and is reported as a generic error.
 */
export class ToolError extends Error {}

export type Args = Record<string, unknown>

/** Refuse arguments the tool doesn't have, rather than appear to act on them. */
export function onlyKeys(args: Args, tool: string, allowed: string[]): void {
  const unknown = Object.keys(args).filter(key => allowed.indexOf(key) === -1)
  if (unknown.length) {
    throw new ToolError(`${tool} has no argument called ${unknown.map(key => `"${key}"`).join(', ')}. It takes: ${allowed.join(', ')}.`)
  }
}

export function has(args: Args, key: string): boolean {
  return args[key] !== undefined
}

/** A trimmed string, or undefined when the argument wasn't passed. */
export function text(args: Args, key: string, max: number): string | undefined {
  const value = args[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new ToolError(`${key} must be text.`)
  const trimmed = value.trim()
  if (trimmed.length > max) throw new ToolError(`${key} is too long (${max} character limit).`)
  return trimmed
}

export function requiredText(args: Args, key: string, max: number): string {
  const value = text(args, key, max)
  if (!value) throw new ToolError(`${key} is required.`)
  return value
}

/** Like `text`, but null (or an empty string) clears the value. */
export function nullableText(args: Args, key: string, max: number): string | null | undefined {
  if (args[key] === null) return null
  const value = text(args, key, max)
  return value === '' ? null : value
}

export function flag(args: Args, key: string): boolean | undefined {
  const value = args[key]
  if (value === undefined) return undefined
  if (typeof value !== 'boolean') throw new ToolError(`${key} must be true or false.`)
  return value
}

export function number(
  args: Args,
  key: string,
  range: { min: number; max: number; integer?: boolean }
): number | undefined {
  const value = args[key]
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !isFinite(value) || (range.integer && Math.floor(value) !== value)) {
    throw new ToolError(`${key} must be a ${range.integer ? 'whole ' : ''}number.`)
  }
  if (value < range.min || value > range.max) {
    throw new ToolError(`${key} must be between ${range.min} and ${range.max}.`)
  }
  return value
}

export function choice<T extends string>(args: Args, key: string, options: readonly T[]): T | undefined {
  const value = args[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string' || options.indexOf(value as T) === -1) {
    throw new ToolError(`${key} must be one of: ${options.join(', ')}.`)
  }
  return value as T
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function email(args: Args, key: string): string {
  const value = requiredText(args, key, 254).toLowerCase()
  if (!EMAIL_RE.test(value)) throw new ToolError(`${key} must be an email address.`)
  return value
}

/** A list of email addresses, as an array or one comma-separated string. */
export function emailList(args: Args, key: string, max: number): string[] | undefined {
  const value = args[key]
  if (value === undefined) return undefined
  const parts = typeof value === 'string' ? value.split(/[,;\s]+/) : value
  if (!Array.isArray(parts)) throw new ToolError(`${key} must be a list of email addresses.`)
  const emails: string[] = []
  for (const part of parts) {
    if (typeof part !== 'string') throw new ToolError(`${key} must be a list of email addresses.`)
    const address = part.trim().toLowerCase()
    if (!address) continue
    if (!EMAIL_RE.test(address) || address.length > 254) throw new ToolError(`"${part}" in ${key} is not an email address.`)
    if (emails.indexOf(address) === -1) emails.push(address)
  }
  if (emails.length > max) throw new ToolError(`${key} can list up to ${max} addresses.`)
  return emails
}

// --- Where the project is ------------------------------------------------------

export type LocationArg =
  | { kind: 'none' }
  | { kind: 'postcode'; postcode: string }
  | { kind: 'point'; latitude: number; longitude: number }

/** A project is placed by postcode or by latitude and longitude — one or the other. */
export function location(args: Args): LocationArg {
  const postcode = text(args, 'postcode', 12)
  const latitude = number(args, 'latitude', { min: -90, max: 90 })
  const longitude = number(args, 'longitude', { min: -180, max: 180 })
  if (postcode !== undefined && (latitude !== undefined || longitude !== undefined)) {
    throw new ToolError('Give a postcode or a latitude and longitude, not both.')
  }
  if (postcode !== undefined) {
    if (!/^[A-Za-z0-9 ]{5,8}$/.test(postcode)) throw new ToolError('postcode must be a full UK postcode, such as "BN1 8TA".')
    return { kind: 'postcode', postcode }
  }
  if (latitude === undefined && longitude === undefined) return { kind: 'none' }
  if (latitude === undefined || longitude === undefined) {
    throw new ToolError('latitude and longitude must be given together.')
  }
  return { kind: 'point', latitude, longitude }
}

// --- Boundaries ------------------------------------------------------------------

/** The same ceiling as the layers API: more than this is unusable on the map. */
export const MAX_LAYER_FEATURES = 20000

// How deeply each geometry's coordinates nest down to a [longitude, latitude] pair.
const COORDINATE_DEPTH: Record<string, number> = {
  Point: 0,
  MultiPoint: 1,
  LineString: 1,
  MultiLineString: 2,
  Polygon: 2,
  MultiPolygon: 3,
}

interface Bounds {
  west: number
  south: number
  east: number
  north: number
}

function checkPosition(position: unknown, bounds: Bounds): void {
  if (
    !Array.isArray(position) ||
    position.length < 2 ||
    typeof position[0] !== 'number' ||
    typeof position[1] !== 'number' ||
    !isFinite(position[0]) ||
    !isFinite(position[1])
  ) {
    throw new ToolError('The boundary has a coordinate that is not a [longitude, latitude] pair.')
  }
  const [lon, lat] = position
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
    // Site plans from UK GIS exports are very often in metres on the national
    // grid; drawn as degrees they would land nowhere near the site.
    throw new ToolError(
      'The boundary’s coordinates are not longitude and latitude (WGS84 / EPSG:4326). ' +
        'They look like British National Grid eastings and northings — convert them to WGS84 first.'
    )
  }
  if (lon < bounds.west) bounds.west = lon
  if (lon > bounds.east) bounds.east = lon
  if (lat < bounds.south) bounds.south = lat
  if (lat > bounds.north) bounds.north = lat
}

function checkCoordinates(coordinates: unknown, depth: number, bounds: Bounds): void {
  if (depth === 0) return checkPosition(coordinates, bounds)
  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    throw new ToolError('The boundary has a geometry with no coordinates.')
  }
  for (const part of coordinates) checkCoordinates(part, depth - 1, bounds)
}

function checkGeometry(geometry: unknown, bounds: Bounds): void {
  const type = (geometry as { type?: unknown } | null)?.type
  if (typeof type !== 'string' || !(type in COORDINATE_DEPTH)) {
    throw new ToolError(
      `The boundary has a geometry of type ${JSON.stringify(type ?? null)}. Use Polygon, MultiPolygon, LineString, MultiLineString, Point or MultiPoint.`
    )
  }
  checkCoordinates((geometry as { coordinates?: unknown }).coordinates, COORDINATE_DEPTH[type], bounds)
}

export interface Boundary {
  geojson: { type: 'FeatureCollection'; features: Array<Record<string, unknown>> }
  /** The middle of everything in it — where to centre the map when nothing else says. */
  centre: { latitude: number; longitude: number }
}

/**
 * Turn whatever GeoJSON Claude was given — a FeatureCollection, one Feature, a
 * bare geometry, or any of those as a JSON string — into the FeatureCollection
 * a map layer stores, checking it will actually draw in the right place.
 */
export function boundary(input: unknown): Boundary {
  let value = input
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      throw new ToolError('The boundary is not valid JSON.')
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ToolError('The boundary must be GeoJSON: a FeatureCollection, a Feature or a geometry.')
  }
  const object = value as Record<string, unknown>

  let features: Array<Record<string, unknown>>
  if (object.type === 'FeatureCollection') {
    if (!Array.isArray(object.features)) throw new ToolError('The boundary’s FeatureCollection has no features array.')
    features = object.features
  } else if (object.type === 'Feature') {
    features = [object]
  } else {
    features = [{ type: 'Feature', properties: {}, geometry: object }]
  }
  if (features.length === 0) throw new ToolError('The boundary has no features.')
  if (features.length > MAX_LAYER_FEATURES) {
    throw new ToolError(
      `The boundary has ${features.length} features, over the limit of ${MAX_LAYER_FEATURES}. Simplify it or split it into separate layers.`
    )
  }

  const bounds: Bounds = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity }
  const cleaned = features.map(feature => {
    if (typeof feature !== 'object' || feature === null || feature.type !== 'Feature') {
      throw new ToolError('Every entry in the boundary’s features must be a GeoJSON Feature.')
    }
    checkGeometry(feature.geometry, bounds)
    const properties = feature.properties
    return {
      type: 'Feature',
      properties: typeof properties === 'object' && properties !== null && !Array.isArray(properties) ? properties : {},
      geometry: feature.geometry,
    }
  })

  return {
    geojson: { type: 'FeatureCollection', features: cleaned },
    centre: {
      latitude: (bounds.south + bounds.north) / 2,
      longitude: (bounds.west + bounds.east) / 2,
    },
  }
}
