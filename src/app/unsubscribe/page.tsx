'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { MapPin, Loader2, CheckCircle } from 'lucide-react'

// Confirm-button flow rather than unsubscribe-on-load: link scanners and
// mail-client prefetchers follow GET links, and they must not be able to
// silently unsubscribe people. One-click unsubscribes (RFC 8058) POST straight
// to /api/unsubscribe instead.
function UnsubscribeContent() {
  const searchParams = useSearchParams()
  const token = searchParams.get('token') || ''

  const [isLoading, setIsLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  // Which list and which address the token identifies, so someone on several
  // project lists can tell what they are leaving. Best-effort: if the lookup
  // fails the generic copy stands and the button still works.
  const [list, setList] = useState<{ projectName: string; email: string; subscribed?: boolean } | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (cancelled || !data?.projectName || !data?.email) return
        setList({ projectName: data.projectName, email: data.email, subscribed: data.subscribed })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [token])

  const handleUnsubscribe = async () => {
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || 'Something went wrong. Please try again.')
      }
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 pb-48 sm:pb-4">{/* pb-48 keeps the button clear of the fixed cookie banner on a short phone screen. */}
      <div className="w-full max-w-md bg-white rounded-xl shadow-lg p-8 text-center">
        <div className="flex items-center justify-center gap-3 mb-8">
          <div className="w-10 h-10 bg-brand-600 rounded-lg flex items-center justify-center">
            <MapPin className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">Placemaker</h1>
        </div>

        {!token ? (
          <>
            <h2 className="text-2xl font-semibold text-slate-900 mb-2">Invalid link</h2>
            <p className="text-slate-600">
              This unsubscribe link is incomplete. Please use the link from the bottom of the email you received.
            </p>
          </>
        ) : done || list?.subscribed === false ? (
          <>
            <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-4" />
            <h2 className="text-2xl font-semibold text-slate-900 mb-2">You&apos;re unsubscribed</h2>
            <p className="text-slate-600">
              {list ? (
                <>
                  You won&apos;t receive any more updates about{' '}
                  <span className="font-medium text-slate-900">{list.projectName}</span> at{' '}
                  <span className="font-medium text-slate-900">{list.email}</span>.
                </>
              ) : (
                <>You won&apos;t receive any more project updates at this address.</>
              )}
            </p>
          </>
        ) : (
          <>
            <h2 className="text-2xl font-semibold text-slate-900 mb-2">Unsubscribe</h2>
            <p className="text-slate-600 mb-6">
              {list ? (
                <>
                  Stop receiving email updates about{' '}
                  <span className="font-medium text-slate-900">{list.projectName}</span> at{' '}
                  <span className="font-medium text-slate-900">{list.email}</span>?
                </>
              ) : (
                <>Stop receiving project update emails from this mailing list?</>
              )}
            </p>

            {error && (
              <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg mb-4">{error}</div>
            )}

            <button
              onClick={handleUnsubscribe}
              disabled={isLoading}
              className="w-full bg-brand-600 text-white py-3 px-4 rounded-lg font-medium hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Unsubscribing...
                </>
              ) : (
                'Unsubscribe'
              )}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export default function UnsubscribePage() {
  return (
    <Suspense fallback={null}>
      <UnsubscribeContent />
    </Suspense>
  )
}
