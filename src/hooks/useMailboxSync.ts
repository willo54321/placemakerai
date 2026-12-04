'use client'

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'

/** One request reads for ~40s at most; a long first sync continues over a few. */
const MAX_ROUNDS = 6

/**
 * Bring the project's connected mailboxes up to date when a tab that shows
 * their emails opens. The server skips mailboxes read in the last few
 * minutes, so this is a no-op for most opens (and for projects without one).
 */
export function useMailboxSync(projectId: string) {
  const queryClient = useQueryClient()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      for (let round = 0; round < MAX_ROUNDS && !cancelled; round++) {
        const res = await fetch(`/api/projects/${projectId}/mailboxes/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        }).catch(() => null)
        if (!res?.ok || cancelled) return
        const result: { ingested: number; more: boolean } = await res.json()
        if (result.ingested > 0) {
          queryClient.invalidateQueries({ queryKey: ['stakeholders', projectId] })
          queryClient.invalidateQueries({ queryKey: ['stakeholder', projectId] })
          queryClient.invalidateQueries({ queryKey: ['enquiries', projectId] })
        }
        if (!result.more) return
      }
    })()
    return () => { cancelled = true }
  }, [projectId, queryClient])
}
