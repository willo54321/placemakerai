'use client'

import { useEffect, useRef, useState } from 'react'
import { Send, CheckCircle, AlertCircle } from 'lucide-react'
import { enquiryReference } from './reference'

const CATEGORIES = [
  { value: 'general', label: 'General Enquiry' },
  { value: 'planning', label: 'Planning Question' },
  { value: 'objection', label: 'Objection' },
  { value: 'support', label: 'Support' },
  { value: 'complaint', label: 'Complaint' },
]

// Primary colour comes from the --embed-primary custom property set by EmbedFormShell.
const inputClass = 'w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-[color:var(--embed-primary)] focus:border-[color:var(--embed-primary)] outline-none transition-all'
const labelClass = 'block text-sm font-medium text-slate-700 mb-1.5'
// 24px on phones, and shrink-0 so the long consent label can't squeeze it.
const checkboxClass = 'mt-0.5 w-6 h-6 sm:w-5 sm:h-5 shrink-0 border-slate-300 rounded'

// Client-side caps matching what the inbox can usefully display; the server
// has the final say.
const LIMITS = {
  submitterName: 100,
  submitterEmail: 200,
  submitterPhone: 40,
  submitterOrg: 150,
  subject: 200,
}

// Advisory only — the server stores the message in full, so we warn rather than
// truncate what someone has already written.
const MESSAGE_GUIDE = 5000

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

export function EnquiryForm({ projectId, projectName }: { projectId: string; projectName: string }) {
  const [form, setForm] = useState({
    submitterName: '',
    submitterEmail: '',
    submitterPhone: '',
    submitterOrg: '',
    subject: '',
    message: '',
    category: 'general',
    gdprConsent: false,
    mailingConsent: false,
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [reference, setReference] = useState('')
  const [subscribed, setSubscribed] = useState(false)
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
    if (!isValidEmail(form.submitterEmail.trim())) {
      errors.submitterEmail = 'Enter an email address in the form name@example.com so we can reply.'
    }
    if (!form.gdprConsent) {
      errors.gdprConsent = 'Please tick this box so we can use your details to reply to you.'
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      ;(errors.submitterEmail ? emailRef : consentRef).current?.focus()
      return
    }

    setFieldErrors({})
    setIsSubmitting(true)
    setError('')

    try {
      const res = await fetch(`/api/embed/${projectId}/enquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit enquiry')
      }

      setSubmitted(true)
      setReference(enquiryReference(data.reference ?? ''))
      setSubscribed(form.mailingConsent)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (submitted) {
    return (
      <div className="max-w-md mx-auto py-10 text-center">
        <CheckCircle className="w-12 h-12 mx-auto mb-4" style={{ color: 'var(--embed-primary)' }} aria-hidden="true" />
        <h1 className="text-2xl font-semibold text-slate-900 mb-2">
          Enquiry submitted
        </h1>
        <p className="text-slate-600 mb-4">
          Thank you for your enquiry. We will reply by email to {form.submitterEmail} as soon as we can.
        </p>
        {reference && (
          <p className="text-sm text-slate-500">
            Quote <span className="font-mono font-medium">{reference}</span> if you get in touch about it.
          </p>
        )}
        {subscribed && (
          <p className="mt-4 text-sm text-slate-500">
            You’ll also get email updates about {projectName}. Every update has an unsubscribe link.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="max-w-xl mx-auto">
      <h1 className="text-2xl font-semibold text-slate-900 mb-6">
        Submit an enquiry
      </h1>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3" role="alert">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-red-700">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name" className={labelClass}>
              Your name <span className="text-red-500">*</span>
            </label>
            <input
              id="name"
              type="text"
              autoComplete="name"
              maxLength={LIMITS.submitterName}
              value={form.submitterName}
              onChange={e => setForm({ ...form, submitterName: e.target.value })}
              className={inputClass}
              required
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
              maxLength={LIMITS.submitterEmail}
              value={form.submitterEmail}
              onChange={e => {
                setForm({ ...form, submitterEmail: e.target.value })
                setFieldErrors(({ submitterEmail: _email, ...rest }) => rest)
              }}
              className={`${inputClass} ${fieldErrors.submitterEmail ? 'border-red-500' : ''}`}
              aria-invalid={fieldErrors.submitterEmail ? true : undefined}
              aria-describedby={fieldErrors.submitterEmail ? 'email-error' : undefined}
              required
            />
            {fieldErrors.submitterEmail && (
              <p id="email-error" className="mt-1 text-sm text-red-600">{fieldErrors.submitterEmail}</p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="phone" className={labelClass}>
              Phone number
            </label>
            <input
              id="phone"
              type="tel"
              autoComplete="tel"
              maxLength={LIMITS.submitterPhone}
              value={form.submitterPhone}
              onChange={e => setForm({ ...form, submitterPhone: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="org" className={labelClass}>
              Organisation
            </label>
            <input
              id="org"
              type="text"
              autoComplete="organization"
              maxLength={LIMITS.submitterOrg}
              value={form.submitterOrg}
              onChange={e => setForm({ ...form, submitterOrg: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="category" className={labelClass}>
            Category
          </label>
          <select
            id="category"
            value={form.category}
            onChange={e => setForm({ ...form, category: e.target.value })}
            className={inputClass}
          >
            {CATEGORIES.map(c => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="subject" className={labelClass}>
            Subject <span className="text-red-500">*</span>
          </label>
          <input
            id="subject"
            type="text"
            maxLength={LIMITS.subject}
            value={form.subject}
            onChange={e => setForm({ ...form, subject: e.target.value })}
            className={inputClass}
            required
          />
        </div>

        <div>
          <label htmlFor="message" className={labelClass}>
            Message <span className="text-red-500">*</span>
          </label>
          <textarea
            id="message"
            value={form.message}
            onChange={e => setForm({ ...form, message: e.target.value })}
            className={`${inputClass} min-h-[120px] resize-y`}
            aria-describedby="message-count"
            required
          />
          <p
            id="message-count"
            className={`mt-1 text-xs text-right ${form.message.length > MESSAGE_GUIDE ? 'text-amber-700' : 'text-slate-500'}`}
          >
            {form.message.length > MESSAGE_GUIDE
              ? `${form.message.length} characters — longer than the ${MESSAGE_GUIDE} we suggest, but you can still send it.`
              : `${form.message.length} / ${MESSAGE_GUIDE}`}
          </p>
        </div>

        <div className="space-y-3 pt-3 border-t border-slate-200">
          <div>
            <div className="flex items-start gap-3">
              <input
                id="gdprConsent"
                ref={consentRef}
                type="checkbox"
                checked={form.gdprConsent}
                onChange={e => {
                  setForm({ ...form, gdprConsent: e.target.checked })
                  setFieldErrors(({ gdprConsent: _consent, ...rest }) => rest)
                }}
                className={checkboxClass}
                style={{ accentColor: 'var(--embed-primary)' }}
                aria-invalid={fieldErrors.gdprConsent ? true : undefined}
                aria-describedby={fieldErrors.gdprConsent ? 'consent-error' : undefined}
              />
              <label htmlFor="gdprConsent" className="text-sm text-slate-600 py-1">
                I consent to my personal data being processed to respond to my enquiry. <span className="text-red-500">*</span>{' '}
                <a href="/privacy" target="_blank" className="underline hover:no-underline">
                  Privacy policy
                </a>
              </label>
            </div>
            {fieldErrors.gdprConsent && (
              <p id="consent-error" className="mt-1 text-sm text-red-600">{fieldErrors.gdprConsent}</p>
            )}
          </div>
          <div className="flex items-start gap-3">
            <input
              id="mailingConsent"
              type="checkbox"
              checked={form.mailingConsent}
              onChange={e => setForm({ ...form, mailingConsent: e.target.checked })}
              className={checkboxClass}
              style={{ accentColor: 'var(--embed-primary)' }}
            />
            <label htmlFor="mailingConsent" className="text-sm text-slate-600 py-1">
              Email me updates about {projectName}. You can unsubscribe at any time.
            </label>
          </div>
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
              Submitting...
            </>
          ) : (
            <>
              <Send size={18} aria-hidden="true" />
              Submit enquiry
            </>
          )}
        </button>
      </form>
    </div>
  )
}
