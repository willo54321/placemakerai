import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { NextResponse } from 'next/server'
import { autoLayerStyle, DEFAULT_LAYER_STYLE } from '@/lib/layer-style'

/**
 * Upper bound on features in one layer. The client checks the serialised size
 * before posting (lib/geo-import.ts); this is the backstop for anything that
 * reaches the API another way.
 */
const MAX_LAYER_FEATURES = 20000

// GET all geo layers for a project
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'CLIENT')
  if (denied) return denied

  const layers = await prisma.geoLayer.findMany({
    where: { projectId: params.id },
    orderBy: { createdAt: 'desc' }
  })

  return NextResponse.json(layers.map(layer => ({
    id: layer.id,
    name: layer.name,
    type: layer.type,
    geojson: layer.geojson,
    style: layer.style,
    visible: layer.visible,
    createdAt: layer.createdAt
  })))
}

// POST new geo layer (from parsed shapefile/geojson)
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  const body = await request.json()

  // Validate required fields
  if (!body.name || !body.geojson) {
    return NextResponse.json(
      { error: 'Missing required fields: name, geojson' },
      { status: 400 }
    )
  }

  // Validate geojson structure
  if (!body.geojson.type || !['FeatureCollection', 'Feature', 'GeometryCollection'].includes(body.geojson.type)) {
    return NextResponse.json(
      { error: 'Invalid GeoJSON: must be FeatureCollection, Feature, or GeometryCollection' },
      { status: 400 }
    )
  }

  // Don't rely on the client's own ceiling: a layer this large is unusable on
  // the map and would be re-served to every visitor through the embed API.
  if (body.geojson.type === 'FeatureCollection') {
    if (!Array.isArray(body.geojson.features)) {
      return NextResponse.json(
        { error: 'Invalid GeoJSON: FeatureCollection has no features array' },
        { status: 400 }
      )
    }
    if (body.geojson.features.length > MAX_LAYER_FEATURES) {
      return NextResponse.json(
        {
          error: `Layer has ${body.geojson.features.length} features, over the limit of ${MAX_LAYER_FEATURES}. Simplify the geometry or split it into separate layers.`,
        },
        { status: 413 }
      )
    }
  }

  // Wrap single Feature in FeatureCollection if needed
  let geojson = body.geojson
  if (geojson.type === 'Feature') {
    geojson = {
      type: 'FeatureCollection',
      features: [geojson]
    }
  }

  const layer = await prisma.geoLayer.create({
    data: {
      projectId: params.id,
      name: body.name,
      type: body.type || 'boundary',
      geojson: geojson,
      // Unstyled imports get a style from their content: red outline for a
      // site boundary, colour by category for land-use style layers.
      style: body.style || (geojson.type === 'FeatureCollection'
        ? { ...autoLayerStyle(body.name, geojson) }
        : { ...DEFAULT_LAYER_STYLE }),
      visible: body.visible ?? true
    }
  })

  return NextResponse.json({
    id: layer.id,
    name: layer.name,
    type: layer.type,
    geojson: layer.geojson,
    style: layer.style,
    visible: layer.visible,
    createdAt: layer.createdAt
  })
}
