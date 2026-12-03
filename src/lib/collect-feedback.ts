import { prisma } from '@/lib/db'
import { answerFields, type FormFieldDef } from '@/lib/form-fields'
import { FeedbackItem } from '@/lib/ai'
import type { ProjectContext } from '@/lib/analysis-input'

/**
 * Gather every analysable piece of feedback for a project: approved map pins,
 * form responses and public enquiries. Used by the analytics routes and the
 * analysis workspace, so all of them see an identical corpus.
 */
export async function collectFeedback(projectId: string): Promise<FeedbackItem[]> {
  const feedbackItems: FeedbackItem[] = []

  // Get public pins. Feedback pins join the corpus once approved (approval
  // gates publication, and only published opinions are analysed). Issue
  // reports are consented submissions to the project team — like enquiries —
  // so they are all analysable whether or not the admin publishes them.
  const pins = await prisma.publicPin.findMany({
    where: { projectId, OR: [{ approved: true }, { mode: 'issues' }] },
    orderBy: { createdAt: 'desc' },
  })

  pins.forEach(pin => {
    feedbackItems.push({
      id: pin.id,
      type: 'pin',
      content: pin.comment,
      category: pin.category,
      latitude: pin.latitude,
      longitude: pin.longitude,
      createdAt: pin.createdAt,
    })
  })

  // Get form responses
  const forms = await prisma.feedbackForm.findMany({
    where: { projectId },
    include: { responses: true },
  })

  forms.forEach(form => {
    const fields = answerFields((form.fields as unknown as FormFieldDef[]) ?? []).map(f => ({ ...f, id: String(f.id ?? f.label) }))

    form.responses.forEach(response => {
      const data = response.data as Record<string, unknown>

      // Extract text content from response - check both by field.id and field.label
      const textContent = fields
        .filter(f => ['text', 'textarea'].includes(f.type))
        .map(f => {
          const value = data[f.id] || data[f.label]
          if (value && typeof value === 'string') {
            return `${f.label}: ${value}`
          }
          return null
        })
        .filter(Boolean)
        .join('. ')

      // Also capture any text fields submitted directly by label (for external forms)
      const directTextContent = Object.entries(data)
        .filter(([key, value]) => {
          // Skip if already captured via fields
          const isFieldKey = fields.some(f => f.id === key || f.label === key)
          return typeof value === 'string' && value.length > 10 && !isFieldKey
        })
        .map(([key, value]) => `${key}: ${value}`)
        .join('. ')

      const combinedContent = [textContent, directTextContent].filter(Boolean).join('. ')

      if (combinedContent) {
        feedbackItems.push({
          id: response.id,
          type: 'form',
          content: combinedContent,
          createdAt: response.submittedAt,
        })
      }
    })
  })

  // Get public enquiries (submitted via the embed enquiry form). Their
  // subject + message is analysable free text, so they join the same corpus
  // as pins and form responses. Threads the team started, and correspondence
  // the project address was only copied on, aren't public feedback.
  const enquiries = await prisma.enquiry.findMany({
    where: { projectId, channel: { notIn: ['outbound', 'copied'] } },
    orderBy: { createdAt: 'desc' },
  })

  enquiries.forEach(enquiry => {
    const content = [enquiry.subject, enquiry.message]
      .map(part => part?.trim())
      .filter(Boolean)
      .join(': ')

    if (content) {
      feedbackItems.push({
        id: enquiry.id,
        type: 'enquiry',
        content,
        category: enquiry.category,
        createdAt: enquiry.createdAt,
      })
    }
  })

  return feedbackItems
}

/**
 * What the consultation is about, for the analysis prompts: stance is judged
 * against the proposal, so the models need to be told what it is.
 */
export async function getProjectContext(projectId: string): Promise<ProjectContext | null> {
  return prisma.project.findUnique({
    where: { id: projectId },
    select: { name: true, description: true },
  })
}

/**
 * The project's boundary layer geojson, if it has one — the frame of
 * reference for naming spatial findings.
 */
export async function getBoundaryGeojson(projectId: string): Promise<unknown | null> {
  const layer = await prisma.geoLayer.findFirst({
    where: { projectId, type: 'boundary' },
    orderBy: { createdAt: 'asc' },
  })
  return layer?.geojson ?? null
}
