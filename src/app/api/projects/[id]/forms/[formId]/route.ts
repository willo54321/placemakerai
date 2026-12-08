import { prisma } from '@/lib/db'
import { logAudit } from '@/lib/audit'
import { authorizeProject } from '@/lib/api-auth'
import { getAuth } from '@/lib/auth'
import { canAccessProject } from '@/lib/permissions'
import { NextResponse } from 'next/server'

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string; formId: string }> }
) {
  const params = await props.params;
  const session = await getAuth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const access = await canAccessProject(session.user.id, params.id)
  if (!access.canAccess) {
    return NextResponse.json({ error: 'Forbidden: No access to this project' }, { status: 403 })
  }

  const form = await prisma.feedbackForm.findFirst({
    where: { id: params.formId, projectId: params.id },
    include: { responses: true },
  })

  if (!form) {
    return NextResponse.json({ error: 'Form not found' }, { status: 404 })
  }

  // Whether this person may change the responses, as the project route reports it.
  return NextResponse.json({ ...form, _isAdmin: access.isAdmin })
}

export async function DELETE(
  request: Request,
  props: { params: Promise<{ id: string; formId: string }> }
) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  const form = await prisma.feedbackForm.findFirst({
    where: { id: params.formId, projectId: params.id },
  })

  if (!form) {
    return NextResponse.json({ error: 'Form not found' }, { status: 404 })
  }

  await prisma.feedbackForm.delete({
    where: { id: params.formId },
  })

  await logAudit({
    projectId: params.id,
    action: 'form.delete',
    targetType: 'FeedbackForm',
    targetId: params.formId,
    detail: { name: form.name },
  })

  return NextResponse.json({ success: true })
}
