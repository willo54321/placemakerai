import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { logAudit } from '@/lib/audit'
import { recordMailingConsent } from '@/lib/subscribers'
import type { FormFieldDef } from '@/lib/form-fields'
import { mailingOptIn, receivedTimes, sanitisePaperData } from '@/lib/paper-responses'

// Save paper forms the team has scanned and reviewed, as hard-copy responses.
// Unlike the public POST this is the team entering forms on respondents'
// behalf, so it works on a closed or unpublished form too.
const MAX_FORMS = 200

export async function POST(request: Request, props: { params: Promise<{ id: string; formId: string }> }) {
  const params = await props.params
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  let body: { receivedOn?: unknown; responses?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const submitted = body.responses
  if (!Array.isArray(submitted) || submitted.length === 0) {
    return NextResponse.json({ error: 'No forms to save' }, { status: 400 })
  }
  if (submitted.length > MAX_FORMS) {
    return NextResponse.json({ error: `Save up to ${MAX_FORMS} forms at a time` }, { status: 400 })
  }

  const form = await prisma.feedbackForm.findFirst({
    where: { id: params.formId, projectId: params.id },
    select: { fields: true },
  })
  if (!form) {
    return NextResponse.json({ error: 'Form not found' }, { status: 404 })
  }
  const fields = (form.fields as unknown as FormFieldDef[]) ?? []

  const answers: Array<Record<string, unknown>> = []
  for (let i = 0; i < submitted.length; i++) {
    const data = sanitisePaperData(fields, (submitted[i] as { data?: unknown } | null)?.data)
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: `Form ${i + 1} has no answers — leave it out or fill it in` }, { status: 400 })
    }
    // Same cap as an online submission.
    if (JSON.stringify(data).length > 20000) {
      return NextResponse.json({ error: `Form ${i + 1} is too long to save` }, { status: 400 })
    }
    answers.push(data)
  }

  const times = receivedTimes(body.receivedOn, answers.length)
  if (!times) {
    return NextResponse.json({ error: 'The received date must be today or earlier' }, { status: 400 })
  }

  // `gdprConsent` records consent given through the online form; a paper
  // form's consent is on the paper, so it is left unset here.
  const created = await prisma.$transaction(
    answers.map((data, i) => prisma.feedbackResponse.create({
      data: { formId: params.formId, data: data as object, hardCopy: true, submittedAt: times[i] },
      select: { id: true },
    })),
  )

  for (let i = 0; i < answers.length; i++) {
    const optIn = mailingOptIn(fields, answers[i])
    if (optIn) {
      await recordMailingConsent({ projectId: params.id, ...optIn, source: 'feedback_form', sourceId: created[i].id })
    }
  }

  await logAudit({
    projectId: params.id,
    action: 'form.response.import',
    targetType: 'FeedbackForm',
    targetId: params.formId,
    detail: { count: created.length, receivedOn: times[0].toISOString().slice(0, 10) },
  })

  return NextResponse.json({ saved: created.length })
}
