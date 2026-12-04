import { NextResponse, after } from 'next/server'
import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { importRepresentativesForProject } from '@/lib/import-representatives'
import { summariseEmailEngagements } from '@/lib/engagement-ai'
import { rescanProjectMailboxes, syncProjectMailboxes } from '@/lib/mailbox-sync'

// External lookups (postcodes.io, Parliament, ModernGov) can be slow.
export const maxDuration = 60

// POST - Seed the stakeholder register with the project's MP and councillors,
// resolved from the project's coordinates. Idempotent; requires ADMIN.
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  const project = await prisma.project.findUnique({
    where: { id: params.id },
    select: { latitude: true, longitude: true },
  })
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }
  if (project.latitude == null || project.longitude == null) {
    return NextResponse.json(
      { error: 'Set the project location first — representatives are looked up from its coordinates' },
      { status: 400 }
    )
  }

  const summary = await importRepresentativesForProject(params.id)
  if (!summary) {
    return NextResponse.json(
      { error: 'Could not resolve representatives for this location' },
      { status: 502 }
    )
  }

  // Much of a connected mailbox's history is only kept where someone in the
  // register is on it, so have the next sync look back for correspondence
  // with the new entries.
  await rescanProjectMailboxes(params.id)
  after(async () => {
    const result = await syncProjectMailboxes(params.id, { budgetMs: 25_000 })
    await summariseEmailEngagements({ ids: result.pending })
  })

  return NextResponse.json(summary)
}
