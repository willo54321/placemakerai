import { prisma } from '@/lib/db'
import { isAcceptingSubmissions, closedMessage } from '@/lib/project-status'
import { NextResponse, after } from 'next/server'
import { rateLimitResponse } from '@/lib/rate-limit'
import { recordMailingConsent } from '@/lib/subscribers'
import { captureEmailEvents } from '@/lib/engagement-ai'
import { submissionEvent } from '@/lib/stakeholder-email-log'

// CORS headers for cross-origin form submissions
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

// Handle preflight requests
export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders })
}

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  // Keyed on apparent IP, so one NAT covers a whole office or school — the
  // ceiling has to leave room for more than one person per minute.
  const limited = await rateLimitResponse(request, 'embed-enquiry', 20, 60_000)
  if (limited) return limited

  // Verify project exists and has embed enabled
  const project = await prisma.project.findUnique({
    where: { id: params.id },
    select: {
      id: true,
      embedEnabled: true,
      status: true,
    },
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404, headers: corsHeaders })
  }

  if (!isAcceptingSubmissions(project.status)) {
    return NextResponse.json(
      { error: closedMessage(project.status) },
      { status: 403, headers: corsHeaders }
    )
  }

  if (!project.embedEnabled) {
    return NextResponse.json({ error: 'Enquiries not enabled' }, { status: 403, headers: corsHeaders })
  }

  let body: any
  try {
    body = await request.json()
  } catch {
    body = null
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: corsHeaders })
  }

  // Name every problem in one response so submitters don't discover the
  // contract one error at a time.
  // Error messages must use the ACTUAL field names of the API contract, so
  // integrators can fix their payload from the message alone.
  const missing = (['submitterName', 'submitterEmail', 'subject', 'message'] as const).filter(
    field => !body[field]
  )
  const errors: string[] = missing.length ? [`missing required field${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`] : []

  const KNOWN_FIELDS = ['submitterName', 'submitterEmail', 'submitterPhone', 'submitterOrg', 'subject', 'message', 'category', 'gdprConsent', 'mailingConsent']
  const unknownFields = Object.keys(body).filter(k => !KNOWN_FIELDS.includes(k))
  if (unknownFields.length > 0) {
    errors.push(`unknown field${unknownFields.length > 1 ? 's' : ''}: ${unknownFields.join(', ')} (accepted fields: ${KNOWN_FIELDS.slice(0, -1).join(', ')})`)
  }

  if (body.submitterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.submitterEmail)) {
    errors.push('submitterEmail must be a valid email address')
  }
  if (!body.gdprConsent) {
    errors.push('GDPR consent is required')
  }
  if (errors.length > 0) {
    return NextResponse.json({ error: errors.join('; ') }, { status: 400, headers: corsHeaders })
  }

  const enquiry = await prisma.enquiry.create({
    data: {
      projectId: params.id,
      submitterName: body.submitterName,
      submitterEmail: body.submitterEmail,
      submitterPhone: body.submitterPhone || null,
      submitterOrg: body.submitterOrg || null,
      subject: body.subject,
      message: body.message,
      category: body.category || 'general',
      gdprConsent: true,
      gdprConsentDate: new Date(),
    },
  })

  // Opt-in to the project mailing list. Strict === true: webhook integrations
  // often send checkbox values as strings, and "false" must not count as
  // consent.
  if (body.mailingConsent === true) {
    await recordMailingConsent({
      projectId: params.id,
      email: body.submitterEmail,
      name: body.submitterName,
      source: 'enquiry',
      sourceId: enquiry.id,
    })
  }

  after(() => captureEmailEvents(params.id, [submissionEvent(enquiry)]))

  return NextResponse.json({
    success: true,
    reference: enquiry.id,
    message: 'Your enquiry has been submitted successfully.',
  }, { headers: corsHeaders })
}
