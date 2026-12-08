import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { answerFields, type FormFieldDef } from '@/lib/form-fields'
import { readCompletedPage, type PageImageMediaType } from '@/lib/response-reader'

// Read one scanned page of a completed paper form against this form's
// questions. The browser sends a stack a page at a time and groups the
// readings into forms for review; nothing is saved here — reviewed forms go
// to the responses POST.
export const maxDuration = 60

const ALLOWED: PageImageMediaType[] = ['image/jpeg', 'image/png', 'image/webp']
// One page as base64 — the browser scales pages down to stay well inside this
// and the platform's request size limit.
const MAX_BASE64 = 4_000_000

export async function POST(request: Request, props: { params: Promise<{ id: string; formId: string }> }) {
  const params = await props.params
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  let body: { base64?: unknown; mediaType?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const { base64, mediaType } = body
  if (typeof base64 !== 'string' || !base64) {
    return NextResponse.json({ error: 'No page provided' }, { status: 400 })
  }
  if (typeof mediaType !== 'string' || !ALLOWED.includes(mediaType as PageImageMediaType)) {
    return NextResponse.json({ error: 'Pages must be JPEG, PNG or WebP images' }, { status: 400 })
  }
  if (base64.length > MAX_BASE64) {
    return NextResponse.json({ error: 'That page is too large' }, { status: 413 })
  }

  const form = await prisma.feedbackForm.findFirst({
    where: { id: params.formId, projectId: params.id },
    select: { fields: true },
  })
  if (!form) {
    return NextResponse.json({ error: 'Form not found' }, { status: 404 })
  }
  const fields = (form.fields as unknown as FormFieldDef[]) ?? []
  if (answerFields(fields).length === 0) {
    return NextResponse.json({ error: 'This form has no questions to read answers for' }, { status: 422 })
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'AI reading is not configured' }, { status: 503 })
  }

  try {
    const reading = await readCompletedPage(fields, { base64, mediaType: mediaType as PageImageMediaType })
    return NextResponse.json(reading)
  } catch (error) {
    console.error('Paper response read error:', error)
    return NextResponse.json({ error: 'Could not read that page' }, { status: 502 })
  }
}
