'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle, AlertCircle, Mail } from 'lucide-react'

// Primary colour comes from the --embed-primary custom property set by EmbedFormShell.
const inputClass = 'w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[color:var(--embed-primary)] focus:border-[color:var(--embed-primary)] outline-none transition-all'
const labelClass = 'block text-sm font-medium text-slate-700 mb-1.5'
// 24px on phones, and shrink-0 so the long consent label can't squeeze it.
const checkboxClass = 'mt-0.5 w-6 h-6 sm:w-5 sm:h-5 shrink-0 border-slate-300 rounded'

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

export function SubscribeForm({ projectId, projectName }: { projectId: string; projectName: string }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [gdprConsent, setGdprConsent] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  // Submitting before hydration would navigate away instead of posting.
  const [ready, setReady] = useState(false)
  const consentRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  useEffect(() => setReady(true), [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const errors: Record<string, string> = {}
    if (!isValidEmail(email.trim())) {
      errors.email = 'Enter an email address in the form name@example.com.'
    }
    if (!gdprConsent) {
      errors.gdprConsent = 'Please tick this box so we can email you updates.'
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      ;(errors.email ? emailRef : consentRef).current?.focus()
      return
    }

    setFieldErrors({})
    setIsSubmitting(true)
    setError('')

    try {
      const res = await fetch(`/api/embed/${projectId}/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name: name.trim() || undefined, gdprConsent }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || 'Could not subscribe. Please try again.')
      }
      setSubmitted(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (submitted) {
    return (
      <div className="max-w-md mx-auto py-8 text-center">
        <CheckCircle className="w-12 h-12 mx-auto mb-4" style={{ color: 'var(--embed-primary)' }} aria-hidden="true" />
        <h1 className="text-2xl font-semibold text-slate-900 mb-2">You’re subscribed</h1>
        <p className="text-slate-600">We’ll email you updates about {projectName}.</p>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto">
      <h1 className="text-2xl font-semibold text-slate-900 mb-6">
        Get updates about {projectName}
      </h1>

      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3" role="alert">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-red-700">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="name" className={labelClass}>Name</label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            maxLength={100}
            value={name}
            onChange={e => setName(e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="email" className={labelClass}>
            Email address <span className="text-red-500">*</span>
          </label>
          <input
            id="email"
            ref={emailRef}
            type="email"
            autoComplete="email"
            maxLength={200}
            value={email}
            onChange={e => {
              setEmail(e.target.value)
              setFieldErrors(({ email: _email, ...rest }) => rest)
            }}
            className={`${inputClass} ${fieldErrors.email ? 'border-red-500' : ''}`}
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={fieldErrors.email ? 'email-error' : undefined}
            required
          />
          {fieldErrors.email && (
            <p id="email-error" className="mt-1 text-sm text-red-600">{fieldErrors.email}</p>
          )}
        </div>

        <div>
          <div className="flex items-start gap-3">
            <input
              id="gdprConsent"
              ref={consentRef}
              type="checkbox"
              checked={gdprConsent}
              onChange={e => {
                setGdprConsent(e.target.checked)
                setFieldErrors(({ gdprConsent: _consent, ...rest }) => rest)
              }}
              className={checkboxClass}
              style={{ accentColor: 'var(--embed-primary)' }}
              aria-invalid={fieldErrors.gdprConsent ? true : undefined}
              aria-describedby={fieldErrors.gdprConsent ? 'consent-error' : undefined}
            />
            <label htmlFor="gdprConsent" className="text-sm text-slate-600 py-1">
              I agree to receive email updates about {projectName}. You can unsubscribe at any time. <span className="text-red-500">*</span>{' '}
              <a href="/privacy" target="_blank" className="underline hover:no-underline">
                Privacy policy
              </a>
            </label>
          </div>
          {fieldErrors.gdprConsent && (
            <p id="consent-error" className="mt-1 text-sm text-red-600">{fieldErrors.gdprConsent}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting || !ready}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white rounded-lg hover:brightness-90 focus:ring-2 focus:ring-[color:var(--embed-primary)] focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          style={{ backgroundColor: 'var(--embed-primary)' }}
        >
          {isSubmitting ? (
            <>
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Subscribing...
            </>
          ) : (
            <>
              <Mail size={18} aria-hidden="true" />
              Subscribe
            </>
          )}
        </button>
      </form>
    </div>
  )
}
