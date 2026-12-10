'use client'

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'

/** One request reads for ~40s at most; a long first sync continues over a few. */
const MAX_ROUNDS = 6
/** How often an open tab checks for new mail. */
const CHECK_EVERY_MS = 60_000

/**
 * Keep the project's connected mailboxes up to date while a tab that shows
 * their emails is open: when it opens, then every minute while the page is in
 * view, and straight away when it comes back into view after a minute or more.
 * The server skips mailboxes read in the last 45 seconds, so most checks cost
 * nothing (and projects without a mailbox never read one).
 */
export function useMailboxSync(projectId: string) {
  const queryClient = useQueryClient()

  useEffect(() => {
    let cancelled = false
    let running = false
    let lastCheck = 0

    const check = async () => {
      if (cancelled || running || document.visibilityState !== 'visible') return
      running = true
      lastCheck = Date.now()
      try {
        for (let round = 0; round < MAX_ROUNDS && !cancelled; round++) {
          const res = await fetch(`/api/projects/${projectId}/mailboxes/sync`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          }).catch(() => null)
          if (!res?.ok || cancelled) return
          const result: { ingested: number; changed?: number; more: boolean } = await res.json()
          // New mail, or a bounce that marked an email here as not delivered.
          if (result.ingested > 0 || (result.changed ?? 0) > 0) {
            queryClient.invalidateQueries({ queryKey: ['stakeholders', projectId] })
            queryClient.invalidateQueries({ queryKey: ['stakeholder', projectId] })
            queryClient.invalidateQueries({ queryKey: ['enquiries', projectId] })
            // An open thread, for a reply that joined it.
            queryClient.invalidateQueries({ queryKey: ['enquiry', projectId] })
          }
          if (!result.more) return
        }
      } finally {
        running = false
      }
    }

    const backInView = () => {
      if (Date.now() - lastCheck >= CHECK_EVERY_MS) check()
    }

    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', backInView)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', backInView)
    }
  }, [projectId, queryClient])
}
