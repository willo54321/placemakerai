import { prisma } from '@/lib/db'
import { NextResponse } from 'next/server'
import { readMapAreas } from '@/lib/map-areas'
import { plotZone } from '@/lib/plot-zones'
import { isAcceptingSubmissions, closedMessage } from '@/lib/project-status'
import { rateLimitResponse } from '@/lib/rate-limit'

// A map crowded with more pins than this is unreadable anyway, and the embed
// payload has to stay bounded however long a consultation runs.
const MAX_PINS = 500

// Public API - no auth required
// Returns project data for embedding (if embedEnabled)
export async function GET(request: Request, props0: { params: Promise<{ id: string }> }) {
  const params = await props0.params;
  // Every visitor hits this on every load, and one NAT can carry a whole
  // office, so the ceiling only has to stop a scripted hammering.
  const limited = await rateLimitResponse(request, 'embed-read', 300, 60_000, params.id)
  if (limited) return limited

  // ?mode=issues serves the construction-issue reporter embed: same project
  // config, but intake-only — issue reports are never served publicly, so the
  // pin set is always empty in issues mode regardless of any admin state.
  const { searchParams } = new URL(request.url)
  const mode = searchParams.get('mode') === 'issues' ? 'issues' : 'feedback'

  const project = await prisma.project.findUnique({
    where: { id: params.id },
    include: {
      imageOverlays: {
        where: { visible: true },
        orderBy: { createdAt: 'asc' }
      },
      publicPins: {
        where: mode === 'issues' ? { id: { in: [] } } : { approved: true, mode: 'feedback' },
        // id breaks createdAt ties, so the capped slice is the same set on
        // every request instead of varying between pins sharing a timestamp.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MAX_PINS
      },
      geoLayers: {
        where: { type: 'plot', visible: true },
        orderBy: { createdAt: 'asc' }
      }
    }
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  if (!project.embedEnabled) {
    return NextResponse.json({ error: 'Embedding not enabled for this project' }, { status: 403 })
  }

  if (mode === 'issues' && !project.issuesEnabled) {
    return NextResponse.json({ error: 'Issue reporting not enabled for this project' }, { status: 403 })
  }

  // The pin array is capped, so the embed would otherwise report the cap as the
  // real figure. Only costs a query when the cap actually bit.
  const capped = project.publicPins.length === MAX_PINS
  const totalPins = capped
    ? await prisma.publicPin.count({ where: { projectId: project.id, approved: true, mode: 'feedback' } })
    : project.publicPins.length

  // Return only public-safe data
  return NextResponse.json({
    id: project.id,
    name: project.name,
    description: project.description,
    latitude: project.latitude,
    longitude: project.longitude,
    mapZoom: project.mapZoom,
    allowPins: project.allowPins,
    allowDrawing: project.allowDrawing,
    // Lets the embed say the consultation has ended rather than letting
    // someone write a comment the submit endpoint will then refuse.
    closed: !isAcceptingSubmissions(project.status),
    closedMessage: isAcceptingSubmissions(project.status) ? null : closedMessage(project.status),
    issuesEnabled: project.issuesEnabled,
    mode,
    // Styling customization
    embedPrimaryColor: project.embedPrimaryColor,
    embedFontFamily: project.embedFontFamily,
    embedHideStreetLabels: project.embedHideStreetLabels,
    embedReferenceOnly: project.embedReferenceOnly,
    embedDefaultSatellite: project.embedDefaultSatellite,
    overlays: project.imageOverlays.map(o => ({
      id: o.id,
      name: o.name,
      imageUrl: o.imageUrl,
      bounds: [[o.southLat, o.westLng], [o.northLat, o.eastLng]],
      opacity: o.opacity,
      rotation: o.rotation,
      color: o.color,
    })),
    areas: readMapAreas(project.mapAreas),
    // No name/email here: submitter identity never appears on public surfaces.
    pins: project.publicPins.map(p => ({
      id: p.id,
      shapeType: p.shapeType,
      latitude: p.latitude,
      longitude: p.longitude,
      geometry: p.geometry,
      category: p.category,
      comment: p.comment,
      votes: p.votes,
      createdAt: p.createdAt,
    })),
    totalPins,
    zones: project.geoLayers.map(plotZone)
  }, {
    // Nothing here is per-visitor, so a short shared cache absorbs the load of
    // a busy consultation; a new pin or an approval shows up seconds later.
    headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' }
  })
}
