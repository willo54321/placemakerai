/**
 * Client-side rules for importing a GeoJSON or shapefile layer.
 *
 * Two limits matter and neither is cosmetic. A layer travels to the API as JSON
 * in a request body, and a serverless request body is capped at 4.5MB — so an
 * import that works against a local dev server fails in production unless the
 * payload is checked before it is sent. And the parse itself is synchronous, so
 * an unbounded file locks the tab rather than showing a spinner.
 *
 * Pure functions, so the shapes below are unit-tested rather than discovered
 * from a failed import.
 */

type Feature = { type: 'Feature'; geometry?: unknown; properties?: unknown }
export type FeatureCollection = { type: 'FeatureCollection'; features: Feature[] }

/** Request-body ceiling, kept under the 4.5MB serverless limit. */
export const GEO_MAX_PAYLOAD_BYTES = 4 * 1024 * 1024

/** Raw file ceiling, so an enormous file fails fast instead of freezing the tab. */
export const GEO_MAX_FILE_BYTES = 30 * 1024 * 1024

const GEOMETRY_TYPES = [
  'Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon',
]

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/**
 * Coerce whatever a .geojson file or shpjs handed us into a FeatureCollection,
 * or explain why it cannot be one. Accepts a FeatureCollection, a single
 * Feature, a bare geometry, a GeometryCollection, and the array of
 * FeatureCollections shpjs returns for a multi-layer shapefile.
 */
export function normaliseImportedGeojson(
  parsed: unknown
): { geojson: FeatureCollection } | { error: string } {
  // shpjs returns an array of FeatureCollections for a multi-layer shapefile.
  if (Array.isArray(parsed)) {
    const features = parsed.flatMap(fc =>
      isObj(fc) && Array.isArray(fc.features) ? (fc.features as Feature[]) : []
    )
    if (features.length === 0) return { error: 'That shapefile contains no features.' }
    return { geojson: { type: 'FeatureCollection', features } }
  }

  if (!isObj(parsed) || typeof parsed.type !== 'string') {
    return { error: 'That file is not GeoJSON — no "type" was found.' }
  }

  const type = parsed.type

  if (type === 'FeatureCollection') {
    if (!Array.isArray(parsed.features)) {
      return { error: 'That FeatureCollection has no "features" array.' }
    }
    if (parsed.features.length === 0) {
      return { error: 'That file contains no features.' }
    }
    return { geojson: { type: 'FeatureCollection', features: parsed.features as Feature[] } }
  }

  if (type === 'Feature') {
    return { geojson: { type: 'FeatureCollection', features: [parsed as Feature] } }
  }

  if (type === 'GeometryCollection') {
    const geometries = Array.isArray(parsed.geometries) ? parsed.geometries : []
    if (geometries.length === 0) {
      return { error: 'That GeometryCollection is empty.' }
    }
    return {
      geojson: {
        type: 'FeatureCollection',
        features: geometries.map(geometry => ({ type: 'Feature', geometry, properties: {} })),
      },
    }
  }

  if (GEOMETRY_TYPES.includes(type)) {
    return {
      geojson: {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: parsed, properties: {} }],
      },
    }
  }

  return { error: `Unsupported GeoJSON type "${type}".` }
}

/**
 * Longitude/latitude sanity check. A shapefile in a projected CRS that was not
 * reprojected parses perfectly and then draws nowhere on the map, which is
 * indistinguishable from a broken import unless it is named.
 */
export function looksUnprojected(geojson: FeatureCollection): boolean {
  let checked = 0
  let outside = 0
  const visit = (coords: unknown): void => {
    if (checked >= 500) return
    if (Array.isArray(coords) && typeof coords[0] === 'number') {
      const [lng, lat] = coords as number[]
      checked++
      if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) {
        outside++
      }
    } else if (Array.isArray(coords)) {
      for (const c of coords) visit(c)
    }
  }
  for (const f of geojson.features) {
    visit((f.geometry as { coordinates?: unknown } | undefined)?.coordinates)
    if (checked >= 500) break
  }
  return checked > 0 && outside / checked > 0.5
}

export function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`
}
