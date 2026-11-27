// A stored plot layer as the public map draws it. The embed API serves these,
// and the plan reader tester builds the same from a traced plan, so what it
// shows is what a visitor would see.
import { isTourStopIcon } from './tour-icons'

type ZoneGeometry = GeoJSON.Polygon | GeoJSON.LineString | GeoJSON.Point

export interface PlotZone {
  id: string
  name: string
  status: string
  blurb: string
  color: string
  strokeColor: string | null
  geometry: ZoneGeometry | null
  geometries: ZoneGeometry[]
  fillOpacity: number | null
  strokeWidth: number | null
  lineStyle: 'solid' | 'dashed' | 'dotted'
  kind: 'polygon' | 'line' | 'point'
  icon: string | null
  iconImage: string | null
  iconScale: number | null
}

export function plotZone(layer: { id: string; name: string; geojson: unknown; style: unknown }): PlotZone {
  const gj = layer.geojson as any
  const features: any[] = gj?.type === 'FeatureCollection' ? (gj.features ?? []) : gj?.type === 'Feature' ? [gj] : []
  const feature = features[0]
  const props = feature?.properties || {}
  const style = (layer.style as any) || {}
  const firstType = features.find(f => f?.geometry)?.geometry?.type
  return {
    id: layer.id,
    name: layer.name,
    status: props.status || '',
    blurb: props.blurb || '',
    color: style.fillColor || style.strokeColor || '#0E7C86',
    // Outline / line colour when the plan draws it differently from the fill
    // (e.g. a green site boundary with a red edge).
    strokeColor: style.strokeColor || null,
    geometry: feature?.geometry ?? null,
    // Every feature's geometry, so a layer can be a set of parcels, a
    // network of hedgerows or a handful of points rather than one polygon.
    geometries: features.map(f => f?.geometry).filter(Boolean),
    fillOpacity: typeof style.fillOpacity === 'number' ? style.fillOpacity : null,
    strokeWidth: typeof style.strokeWidth === 'number' ? style.strokeWidth : null,
    lineStyle: style.lineStyle === 'dashed' || style.lineStyle === 'dotted' ? style.lineStyle : 'solid',
    kind: firstType === 'Point' || firstType === 'MultiPoint' ? 'point'
      : firstType === 'LineString' || firstType === 'MultiLineString' ? 'line' : 'polygon',
    // Glyph from the shared marker set: points draw as pins, lines carry badges.
    icon: isTourStopIcon(style.icon) ? style.icon : null,
    // The plan's own symbol for this layer, when it was recreated from a masterplan.
    iconImage: typeof style.iconImage === 'string' && /^(https:\/\/|data:image\/(png|webp|jpeg);base64,)/.test(style.iconImage) ? style.iconImage : null,
    iconScale: typeof style.iconScale === 'number' ? Math.min(2, Math.max(0.4, style.iconScale)) : null,
  }
}
