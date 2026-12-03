import { distanceKm, siteContext, type LatLng } from './spatial'

/**
 * How far from a project's site a public submission may be placed.
 *
 * The embed map opens at the project's own zoom, which can be region-wide, so
 * a stray click lands tens of km from the site — feedback nobody can place or
 * act on. With a boundary layer the allowance scales to the site itself;
 * without one it falls back to a radius wider than any single site's catchment.
 */
const FALLBACK_LIMIT_KM = 10
const BOUNDARY_LIMIT_MULTIPLE = 4

export interface ProximityCheck {
  ok: boolean
  /** Distance of the furthest submitted point from the site centre. */
  distanceKm: number
  limitKm: number
}

/**
 * Check a submission's coordinates against the project's site. Returns null
 * when there is nothing to measure — no project centre and no boundary, or no
 * coordinates — so callers accept the submission rather than guess.
 */
export function checkSubmissionProximity(
  positions: LatLng[],
  projectCentre: LatLng | null,
  boundaryGeojson: unknown | null
): ProximityCheck | null {
  const site = siteContext(boundaryGeojson, projectCentre ? [projectCentre] : [])
  if (!site || positions.length === 0) return null

  const limitKm = Math.max(FALLBACK_LIMIT_KM, site.radiusKm * BOUNDARY_LIMIT_MULTIPLE)
  const furthest = Math.max(...positions.map(p => distanceKm(site.centroid, p)))
  return { ok: furthest <= limitKm, distanceKm: furthest, limitKm }
}

/** Distance as a submitter should read it: precise when near, rounded when far. */
export function formatKm(km: number): string {
  return km < 10 ? km.toFixed(1) : String(Math.round(km))
}
