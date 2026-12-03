const MAX_NOTES_LENGTH = 2000

export interface ResolutionUpdate {
  resolved: boolean
  resolvedAt: Date | null
  resolvedNotes?: string | null
}

/**
 * Resolution fields for a resolve/reopen PATCH on a construction-issue report.
 * Reopening keeps resolvedNotes: nothing else records what was done last time,
 * so clearing it would destroy the only copy. Notes change only when the
 * request actually carries them.
 */
export function resolutionUpdate(
  body: { resolved: boolean; resolvedNotes?: unknown },
  now: Date = new Date()
): ResolutionUpdate {
  const update: ResolutionUpdate = {
    resolved: body.resolved,
    resolvedAt: body.resolved ? now : null,
  }

  if (typeof body.resolvedNotes === 'string') {
    update.resolvedNotes = body.resolvedNotes.slice(0, MAX_NOTES_LENGTH).trim() || null
  }

  return update
}
