import { prisma } from '@/lib/db'
import { isAcceptingSubmissions, closedMessage } from '@/lib/project-status'
import { NextResponse } from 'next/server'
import { rateLimitResponse } from '@/lib/rate-limit'
import { recordMailingConsent } from '@/lib/subscribers'
import { sendIssueNotification } from '@/lib/email'
import { ISSUE_CATEGORIES, issueCategoryLabel, parseNotifyEmails, isAllowedIssuePhotoUrl } from '@/lib/issues'
import { extractPositions, type LatLng } from '@/lib/spatial'

const FEEDBACK_CATEGORIES = ['positive', 'negative', 'question', 'comment']

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Public API - submit feedback or a construction-issue report (pin, line, or polygon)
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  // Buckets are keyed on apparent IP, so a school or office behind one NAT
  // shares this quota — hence a ceiling well above what one person needs.
  const limited = await rateLimitResponse(request, 'embed-pins', 60, 60_000)
  if (limited) return limited

  // First check if project exists and has embedding enabled
  const project = await prisma.project.findUnique({
    where: { id: params.id },
    select: {
      embedEnabled: true,
      issuesEnabled: true,
      issueNotifyEmails: true,
      allowDrawing: true,
      latitude: true,
      longitude: true,
      status: true,
      name: true,
      // Frames the proximity check when the project has a red-line boundary.
      geoLayers: {
        where: { type: 'boundary' },
        select: { geojson: true },
        orderBy: { createdAt: 'asc' },
        take: 1
      }
    }
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  // A consultation the public is told has ended must not keep collecting.
  if (!isAcceptingSubmissions(project.status)) {
    return NextResponse.json({ error: closedMessage(project.status) }, { status: 403 })
  }

  if (!project.embedEnabled) {
    return NextResponse.json({ error: 'Feedback not enabled for this project' }, { status: 403 })
  }

  let body: any
  try {
    body = await request.json()
  } catch {
    body = null
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  // "feedback" (proposal feedback) or "issues" (construction-issue report).
  const mode = body.mode === 'issues' ? 'issues' : 'feedback'

  if (mode === 'issues' && !project.issuesEnabled) {
    return NextResponse.json({ error: 'Issue reporting not enabled for this project' }, { status: 403 })
  }

  // Validate shape type
  const validShapeTypes = ['pin', 'line', 'polygon']
  const shapeType = validShapeTypes.includes(body.shapeType) ? body.shapeType : 'pin'

  // allowDrawing governs what a project collects, not just which buttons the
  // embed renders, so shapes must be refused here too. Issue reports come from
  // their own intake embed and are not governed by the feedback map settings.
  if (mode === 'feedback' && shapeType !== 'pin' && !project.allowDrawing) {
    return NextResponse.json({ error: 'Drawing is not enabled for this project' }, { status: 403 })
  }

  // Collect every validation problem so submitters learn the full contract in
  // one round trip instead of fixing errors one at a time.
  const errors: string[] = []

  // Reject unknown fields so integrator typos (e.g. `type` instead of
  // `category`) fail loudly instead of being silently ignored.
  const KNOWN_FIELDS = ['mode', 'shapeType', 'latitude', 'longitude', 'geometry', 'category', 'comment', 'name', 'gdprConsent', 'email', 'mailingConsent', 'photoUrl']
  const unknownFields = Object.keys(body).filter(k => !KNOWN_FIELDS.includes(k))
  if (unknownFields.length > 0) {
    errors.push(`unknown field${unknownFields.length > 1 ? 's' : ''}: ${unknownFields.join(', ')} (accepted fields: ${KNOWN_FIELDS.join(', ')})`)
  }

  if (body.mode !== undefined && !['feedback', 'issues'].includes(body.mode)) {
    errors.push('mode must be "feedback" or "issues"')
  }

  const lat = shapeType === 'pin' ? parseFloat(body.latitude) : null
  const lng = shapeType === 'pin' ? parseFloat(body.longitude) : null

  // Every valid coordinate in the submission, for the proximity check below.
  let positions: LatLng[] = []

  if (shapeType === 'pin') {
    if (!body.latitude || !body.longitude) {
      errors.push('latitude and longitude are required for a pin')
    } else if (
      lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng) ||
      lat < -90 || lat > 90 || lng < -180 || lng > 180
    ) {
      errors.push('latitude must be between -90 and 90 and longitude between -180 and 180')
    } else {
      positions = [{ latitude: lat, longitude: lng }]
    }
  } else {
    if (!body.geometry) {
      errors.push('geometry is required for a line or polygon')
    } else if (!body.geometry.type || !body.geometry.coordinates || !Array.isArray(body.geometry.coordinates)) {
      errors.push('geometry must be GeoJSON with type and coordinates')
    } else {
      positions = extractPositions(body.geometry)
    }
  }

  // Deliberately NOT rejected on distance. A stray pin tens of km away is
  // visible to the team and can be deleted; a refused submission is a lost
  // consultation response, and the radius that would be right for a housing
  // site is wrong for a railway or a cable route. The embed now opens framed
  // on the site, which stops the stray pins at source. checkSubmissionProximity
  // remains available if a per-project limit is ever wanted.

  if (!body.comment) {
    errors.push('comment is required')
  } else if (typeof body.comment !== 'string' || body.comment.length > 2000) {
    errors.push('comment must be 2000 characters or fewer')
  }

  const validCategories = mode === 'issues' ? ISSUE_CATEGORIES as readonly string[] : FEEDBACK_CATEGORIES
  if (body.category !== undefined && !validCategories.includes(body.category)) {
    errors.push(`category must be one of: ${validCategories.join(', ')}`)
  }
  const category = validCategories.includes(body.category)
    ? body.category
    : (mode === 'issues' ? 'other' : 'comment')

  // Issue reports need a way to follow up (and to send the resolution), so
  // name and a valid email are required — unlike map feedback, where email is
  // deliberately not collected (data minimization).
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (mode === 'issues') {
    if (!name) errors.push('name is required for an issue report')
    if (!email || !EMAIL_RE.test(email)) {
      errors.push('a valid email is required for an issue report')
    }
  }
  // Bound every stored string, so an over-long value fails loudly instead of
  // being silently truncated on write.
  if (name.length > 100) errors.push('name must be 100 characters or fewer')
  if (email.length > 255) errors.push('email must be 255 characters or fewer')

  // Optional photo evidence on issue reports. Must be an upload our own
  // issue-photo endpoint produced for this project — never an external URL.
  let photoUrl: string | null = null
  if (body.photoUrl !== undefined && body.photoUrl !== null && body.photoUrl !== '') {
    if (mode !== 'issues') {
      errors.push('photoUrl is only accepted on issue reports')
    } else if (typeof body.photoUrl !== 'string' || !isAllowedIssuePhotoUrl(body.photoUrl, params.id)) {
      errors.push('photoUrl must be an upload returned by the issue-photo endpoint')
    } else {
      photoUrl = body.photoUrl
    }
  }

  if (!body.gdprConsent) {
    errors.push('GDPR consent is required')
  }

  if (errors.length > 0) {
    return NextResponse.json({ error: errors.join('; ') }, { status: 400 })
  }

  const pin = await prisma.publicPin.create({
    data: {
      projectId: params.id,
      mode,
      shapeType,
      latitude: lat,
      longitude: lng,
      geometry: shapeType !== 'pin' ? body.geometry : null,
      category,
      comment: body.comment.slice(0, 2000), // Limit comment length
      name: name.slice(0, 100) || null,
      // Email is collected on issue reports only — feedback pins stay
      // email-free (no reply workflow there).
      email: mode === 'issues' ? email : null,
      photoUrl,
      gdprConsent: true,
      gdprConsentDate: new Date(),
    }
  })

  if (mode === 'issues') {
    // Nudge the nominated recipients (e.g. the site manager). Never fails the
    // submission — sendIssueNotification swallows its own errors.
    const recipients = parseNotifyEmails(project.issueNotifyEmails)
    if (recipients.length > 0) {
      const baseUrl = process.env.NEXTAUTH_URL || 'https://platform.placemakerai.io'
      await sendIssueNotification({
        to: recipients,
        projectId: params.id,
        projectName: project.name,
        categoryLabel: issueCategoryLabel(category),
        reporterName: name,
        reporterEmail: email,
        comment: pin.comment,
        photoUrl: photoUrl && !photoUrl.startsWith('data:') ? photoUrl : null,
        baseUrl,
      })
    }

    if (body.mailingConsent === true) {
      await recordMailingConsent({
        projectId: params.id,
        email,
        name,
        source: 'issue_report',
        sourceId: pin.id,
      })
    }
  }

  return NextResponse.json({
    id: pin.id,
    mode: pin.mode,
    shapeType: pin.shapeType,
    latitude: pin.latitude,
    longitude: pin.longitude,
    geometry: pin.geometry,
    category: pin.category,
    comment: pin.comment,
    votes: pin.votes,
    createdAt: pin.createdAt
  }, { status: 201 })
}
