import { prisma } from '@/lib/db'
import { NextResponse } from 'next/server'
import { parseMapAreas } from '@/lib/map-areas'
import { getAuth } from '@/lib/auth'
import { canAccessProject } from '@/lib/permissions'
import { logAudit } from '@/lib/audit'
import { getSenderDomain, isValidEmailLocalPart } from '@/lib/email-identity'
import { isAllowedLogoUrl } from '@/lib/project-logo'

export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const session = await getAuth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check project access
    const access = await canAccessProject(session.user.id, params.id)
    if (!access.canAccess) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const project = await prisma.project.findUnique({
      where: { id: params.id },
      include: {
        mapMarkers: true,
        feedbackForms: {
          include: {
            _count: { select: { responses: true } },
            // Bounded: recent responses feed the Overview activity stream
            responses: {
              orderBy: { submittedAt: 'desc' },
              take: 10,
              select: { id: true, submittedAt: true, data: true },
            },
          },
        },
        // Bounded: recent enquiries feed the Overview activity stream
        enquiries: {
          where: { channel: { notIn: ['outbound', 'copied'] } },
          orderBy: { createdAt: 'desc' },
          take: 15,
          select: { id: true, submitterName: true, subject: true, createdAt: true },
        },
        imageOverlays: {
          orderBy: { createdAt: 'asc' }
        },
        publicPins: {
          orderBy: { createdAt: 'desc' }
        },
        userAccess: {
          include: {
            user: {
              select: { id: true, name: true, email: true }
            }
          }
        },
      },
    })
    if (!project) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    // Include user's role for this project in the response
    return NextResponse.json({
      ...project,
      _userRole: access.role,
      _isAdmin: access.isAdmin,
      // Domain the project's sending address lives on (null when EMAIL_FROM
      // has no usable domain); lets Settings preview the full address.
      _emailDomain: getSenderDomain(),
    })
  } catch (error) {
    console.error('Failed to fetch project:', error)
    return NextResponse.json({ error: 'Failed to fetch project' }, { status: 500 })
  }
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const session = await getAuth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check project access - need admin role to update
    const access = await canAccessProject(session.user.id, params.id)
    if (!access.canAccess || !access.isAdmin) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 })
    }

    const body = await request.json()

    // Build update data, only including fields that were explicitly provided
    const updateData: Record<string, unknown> = {}

    if (body.name !== undefined) updateData.name = body.name
    if (body.description !== undefined) updateData.description = body.description
    if (body.status !== undefined && ['LIVE', 'CLOSED', 'ARCHIVED'].includes(body.status)) {
      updateData.status = body.status
    }
    if (body.latitude !== undefined) updateData.latitude = body.latitude
    if (body.longitude !== undefined) updateData.longitude = body.longitude
    if (body.mapZoom !== undefined) updateData.mapZoom = body.mapZoom
    if (body.embedEnabled !== undefined) updateData.embedEnabled = body.embedEnabled
    if (body.allowPins !== undefined) updateData.allowPins = body.allowPins
    if (body.allowDrawing !== undefined) updateData.allowDrawing = body.allowDrawing
    if ('embedPrimaryColor' in body) updateData.embedPrimaryColor = body.embedPrimaryColor || null
    if ('embedFontFamily' in body) updateData.embedFontFamily = body.embedFontFamily || null
    if (body.embedHideStreetLabels !== undefined) updateData.embedHideStreetLabels = body.embedHideStreetLabels
    if (body.embedReferenceOnly !== undefined) updateData.embedReferenceOnly = body.embedReferenceOnly
    if (body.embedDefaultSatellite !== undefined) updateData.embedDefaultSatellite = body.embedDefaultSatellite
    if (body.issuesEnabled !== undefined) updateData.issuesEnabled = body.issuesEnabled
    if ('issueNotifyEmails' in body) {
      // Stored as entered; parsed into a clean recipient list at send time.
      updateData.issueNotifyEmails =
        typeof body.issueNotifyEmails === 'string' && body.issueNotifyEmails.trim()
          ? body.issueNotifyEmails.slice(0, 2000)
          : null
    }
    if ('mapAreas' in body) {
      const parsed = parseMapAreas(body.mapAreas ?? [])
      if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
      updateData.mapAreas = parsed.areas
    }
    if ('logoUrl' in body) {
      const raw = body.logoUrl
      if (raw === null || raw === '') {
        updateData.logoUrl = null
      } else if (typeof raw === 'string' && isAllowedLogoUrl(raw, params.id)) {
        updateData.logoUrl = raw
      } else {
        return NextResponse.json({ error: 'Upload the logo from project settings' }, { status: 400 })
      }
    }
    if ('emailLocalPart' in body) {
      const raw = body.emailLocalPart
      if (raw === null || raw === '') {
        updateData.emailLocalPart = null
      } else if (typeof raw === 'string' && isValidEmailLocalPart(raw)) {
        updateData.emailLocalPart = raw
      } else {
        return NextResponse.json(
          { error: 'Sending address may only contain lowercase letters, numbers and hyphens' },
          { status: 400 }
        )
      }
    }

    let project
    try {
      project = await prisma.project.update({
        where: { id: params.id },
        data: updateData,
      })
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        return NextResponse.json(
          { error: 'That sending address is already used by another project' },
          { status: 409 }
        )
      }
      throw err
    }

    await logAudit({
      projectId: params.id,
      action: 'settings.update',
      targetType: 'Project',
      targetId: params.id,
      detail: { fields: Object.keys(updateData) },
    })

    return NextResponse.json(project)
  } catch (error) {
    console.error('Failed to update project:', error)
    return NextResponse.json({ error: 'Failed to update project' }, { status: 500 })
  }
}

export async function DELETE(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const session = await getAuth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Only super admins can delete projects
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { systemRole: true },
    })

    if (user?.systemRole !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Forbidden: Only super admins can delete projects' },
        { status: 403 }
      )
    }

    const deleted = await prisma.project.delete({
      where: { id: params.id },
    })

    await logAudit({
      action: 'project.delete',
      targetType: 'Project',
      targetId: params.id,
      detail: { name: deleted.name },
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to delete project:', error)
    return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 })
  }
}
