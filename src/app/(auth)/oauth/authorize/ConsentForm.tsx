'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { fetchJson } from '@/lib/fetch-json'

type Decision = 'approve' | 'deny'

export default function ConsentForm({ ticket }: { ticket: string }) {
  const [pending, setPending] = useState<Decision | null>(null)
  const [error, setError] = useState('')

  const decide = async (decision: Decision) => {
    setPending(decision)
    setError('')
    try {
      const { redirectTo } = await fetchJson<{ redirectTo: string }>('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket, decision }),
      })
      // Back to Claude, which is waiting for the answer. Stays "pending" until the page goes.
      window.location.assign(redirectTo)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setPending(null)
    }
  }

  return (
    <div className="space-y-3">
      {error && <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg">{error}</div>}
      <button
        type="button"
        onClick={() => decide('approve')}
        disabled={pending !== null}
        className="w-full bg-brand-600 text-white py-3 px-4 rounded-lg font-medium hover:bg-brand-700 focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
      >
        {pending === 'approve' && <Loader2 className="w-5 h-5 animate-spin" />}
        Approve
      </button>
      <button
        type="button"
        onClick={() => decide('deny')}
        disabled={pending !== null}
        className="w-full bg-white text-slate-700 py-3 px-4 rounded-lg font-medium border border-slate-300 hover:bg-slate-50 focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
      >
        {pending === 'deny' && <Loader2 className="w-5 h-5 animate-spin" />}
        Cancel
      </button>
    </div>
  )
}
