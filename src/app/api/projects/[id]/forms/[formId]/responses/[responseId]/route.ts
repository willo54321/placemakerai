import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { logAudit } from '@/lib/audit'

// Delete a single form response (e.g. test submissions). Removal takes it
// out of the analysis corpus on the next run and out of exports immediately.
export async function DELETE(request: Request, props: { params: Promise<{ id: string; formId: string; responseId: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  // Verify the full chain: response → form → this project.
  const response = await prisma.feedbackResponse.findFirst({
    where: { id: params.responseId, formId: params.formId, form: { projectId: params.id } },
  })
  if (!response) {
    return NextResponse.json({ error: 'Response not found' }, { status: 404 })
  }

  await prisma.feedbackResponse.delete({ where: { id: params.responseId } })

  await logAudit({
    projectId: params.id,
    action: 'form.response.delete',
    targetType: 'FeedbackResponse',
    targetId: params.responseId,
    detail: { formId: params.formId, submittedAt: response.submittedAt.toISOString() },
  })

  return NextResponse.json({ success: true })
}

// Mark a response handled / unhandled, or as a hard copy / online response.
// Record-keeping only: neither changes what the public sees, nor what the AI
// analysis reads.
export async function PATCH(request: Request, props: { params: Promise<{ id: string; formId: string; responseId: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  const body = await request.json().catch(() => ({}))
  const given = [body?.handled, body?.hardCopy].filter(v => v !== undefined)
  if (given.length === 0 || given.some(v => typeof v !== 'boolean')) {
    return NextResponse.json({ error: 'handled and hardCopy must be true or false' }, { status: 400 })
  }
  const data: { handled?: boolean; handledAt?: Date | null; hardCopy?: boolean } = {}
  if (body.handled !== undefined) {
    data.handled = body.handled
    data.handledAt = body.handled ? new Date() : null
  }
  if (body.hardCopy !== undefined) data.hardCopy = body.hardCopy

  // Verify the full chain: response → form → this project.
  const response = await prisma.feedbackResponse.findFirst({
    where: { id: params.responseId, formId: params.formId, form: { projectId: params.id } },
    select: { id: true },
  })
  if (!response) {
    return NextResponse.json({ error: 'Response not found' }, { status: 404 })
  }

  const updated = await prisma.feedbackResponse.update({
    where: { id: params.responseId },
    data,
    select: { id: true, handled: true, handledAt: true, hardCopy: true },
  })

  return NextResponse.json(updated)
}
