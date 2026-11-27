import { NextResponse } from 'next/server'
import { authorizeProject } from '@/lib/api-auth'
import { logAudit } from '@/lib/audit'
import { buildStakeholderBrief, BriefError } from '@/lib/stakeholder-brief'

// Each brief is a fresh model call, so allow time for it to finish.
export const maxDuration = 120

// POST — write a meeting brief for one stakeholder from their engagement log.
export async function POST(
  request: Request,
  props: { params: Promise<{ id: string; stakeholderId: string }> }
) {
  const params = await props.params
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  try {
    const brief = await buildStakeholderBrief(params.id, params.stakeholderId)
    await logAudit({
      projectId: params.id,
      action: 'stakeholder.brief',
      targetType: 'stakeholder',
      targetId: params.stakeholderId,
      detail: { entriesRead: brief.entriesRead },
    })
    return NextResponse.json(brief)
  } catch (err) {
    if (err instanceof BriefError) {
      const status = err.message === 'Stakeholder not found' ? 404 : 422
      return NextResponse.json({ error: err.message }, { status })
    }
    console.error('stakeholder brief failed', err)
    return NextResponse.json({ error: 'The brief could not be prepared. Please try again.' }, { status: 500 })
  }
}
