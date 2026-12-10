'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { EmbedCodePanel } from '@/components/EmbedCodePanel'
import { ApiEndpointPanel } from '@/components/ApiEndpointPanel'
import { fetchJson } from '@/lib/fetch-json'

/**
 * Everything the client can put on their own website, in one place.
 *
 * Each piece used to carry its own embed control in whichever tab it belonged
 * to — a snippet on the map tab, a bare link on forms, nothing at all for the
 * enquiry form — so "how do I put this on our site?" had a different answer
 * per feature and no answer for some. This is the single place that question
 * is answered, and the only place embedding is switched on.
 */

interface FeedbackForm {
  id: string
  name: string
  active: boolean
}

interface Project {
  id: string
  name: string
  embedEnabled?: boolean
  issuesEnabled?: boolean
  feedbackForms?: FeedbackForm[]
}

// The public enquiry endpoint's contract (src/app/api/embed/[id]/enquiries).
const ENQUIRY_API_FIELDS = [
  { name: 'submitterName', required: true, description: 'Full name' },
  { name: 'submitterEmail', required: true, description: 'Email address — replies go here' },
  { name: 'subject', required: true, description: 'Short summary' },
  { name: 'message', required: true, description: 'The enquiry' },
  { name: 'gdprConsent', required: true, description: 'Must be true — the person ticked your privacy consent box' },
  { name: 'submitterPhone', description: 'Phone number' },
  { name: 'submitterOrg', description: 'Organisation' },
  { name: 'category', description: 'general (default), planning, objection, support or complaint' },
  { name: 'mailingConsent', description: 'true adds them to the project mailing list — only if they opted in' },
]

// The external form endpoint's contract (src/app/api/projects/[id]/feedback).
const FEEDBACK_API_FIELDS = [
  { name: 'gdprConsent', required: true, description: 'Must be true — the person ticked your privacy consent box' },
  { name: 'name', description: 'Their name, if your form asks for it' },
  { name: 'email', description: 'Their email, if your form asks for it' },
  { name: '…your fields', description: 'Any other field on your form; new fields are detected automatically' },
  { name: 'mailingConsent', description: 'true adds them to the project mailing list — only if they opted in and the form has an email field' },
]

export function EmbedTab({
  projectId,
  project,
  isAdmin,
}: {
  projectId: string
  project: Project
  isAdmin: boolean
}) {
  const queryClient = useQueryClient()
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const embedEnabled = Boolean(project.embedEnabled)
  const [pending, setPending] = useState(false)

  const setEmbedEnabled = useMutation({
    mutationFn: (value: boolean) =>
      fetchJson(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ embedEnabled: value }),
      }),
    onMutate: () => setPending(true),
    onSuccess: (_d, value) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      toast.success(value ? 'Embedding is on' : 'Embedding is off')
    },
    onError: (err: Error) => toast.error(err.message || 'Could not change embedding'),
    onSettled: () => setPending(false),
  })

  const forms = project.feedbackForms || []
  const offHint = 'Turn on embedding above'

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      {/* The switch that gates everything below it, next to what it gates. */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-semibold text-slate-900">Embedding</h2>
            <p className="text-sm text-slate-500 mt-1">
              {embedEnabled
                ? 'Your site can show these and accept submissions.'
                : 'Everything below is switched off until you turn this on.'}
            </p>
          </div>
          {isAdmin ? (
            <button
              onClick={() => setEmbedEnabled.mutate(!embedEnabled)}
              disabled={pending}
              className={embedEnabled ? 'btn-secondary' : 'btn-primary'}
            >
              {pending ? 'Saving…' : embedEnabled ? 'Turn off' : 'Turn on embedding'}
            </button>
          ) : (
            <span className={`text-sm ${embedEnabled ? 'text-green-700' : 'text-amber-600'}`}>
              {embedEnabled ? 'On' : 'Off'}
            </span>
          )}
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold text-slate-900">Paste onto your site</h2>

        <EmbedCodePanel
          title="Feedback map"
          description="Visitors drop pins and draw on your proposals."
          url={`${origin}/embed/${projectId}`}
          height={600}
          enabled={embedEnabled}
          disabledHint={offHint}
          allow="geolocation"
          dataTour="embed-copy"
        />

        <EmbedCodePanel
          title="Enquiry form"
          description="Questions and objections, threaded into your inbox."
          url={`${origin}/embed/${projectId}/enquiry`}
          height={620}
          enabled={embedEnabled}
          disabledHint={offHint}
        />

        <EmbedCodePanel
          title="Mailing list signup"
          description="Collects consented email addresses for project updates."
          url={`${origin}/embed/${projectId}/subscribe`}
          height={460}
          enabled={embedEnabled}
          disabledHint={offHint}
        />

        <EmbedCodePanel
          title="Construction issues"
          description="Residents report noise, dust and access problems. Never shown publicly."
          url={`${origin}/embed/${projectId}/issues`}
          height={600}
          allow="geolocation"
          enabled={embedEnabled && Boolean(project.issuesEnabled)}
          disabledHint={embedEnabled ? 'Turn on issue reporting in Website settings' : offHint}
        />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-semibold text-slate-900">Your feedback forms</h2>
          {forms.length === 0 && (
            <p className="text-sm text-slate-500 mt-1">
              Build a form in Feedback Forms and its embed code will appear here.
            </p>
          )}
        </div>
        {forms.map(form => (
          <EmbedCodePanel
            key={form.id}
            title={form.name}
            url={`${origin}/forms/${form.id}`}
            height={700}
            // The public form page 404s unless embedding is on, so the code is
            // only worth copying when both are true.
            enabled={embedEnabled && form.active}
            disabledHint={embedEnabled ? 'This form is not active' : offHint}
          />
        ))}
      </section>

      {isAdmin && (
        <section className="space-y-3">
          <div>
            <h2 className="font-semibold text-slate-900">Already have a form on your site?</h2>
            <p className="text-sm text-slate-500 mt-1">
              You don&apos;t need the embeds above. Post your existing form to one of these endpoints instead.
            </p>
          </div>
          <ApiEndpointPanel
            title="Contact or enquiry form"
            destination="Arrives in Enquiries as a thread the team can reply to."
            path={`/api/embed/${projectId}/enquiries`}
            embedEnabled={embedEnabled}
            fields={ENQUIRY_API_FIELDS}
            example={{
              submitterName: 'Jane Smith',
              submitterEmail: 'jane@example.com',
              subject: 'Question about the proposals',
              message: 'Will there be a new bus stop on Church Road?',
              category: 'general',
              gdprConsent: true,
              mailingConsent: false,
            }}
            returns="200: { success: true, reference } · 400: { error } naming each problem field"
            limits="Fields not listed above are rejected. Limited to 20 submissions a minute from one IP address."
          />
          <ApiEndpointPanel
            title="Feedback form or survey"
            destination="Arrives in Feedback Forms as a response, counted in the charts."
            path={`/api/projects/${projectId}/feedback`}
            embedEnabled={embedEnabled}
            fields={FEEDBACK_API_FIELDS}
            example={{
              name: 'Jane Smith',
              email: 'jane@example.com',
              comment: 'Support the new footpath',
              gdprConsent: true,
            }}
            returns="200: { success: true, id } · 400: { error }"
            limits="Limited to 10 submissions a minute from one IP address."
          />
        </section>
      )}
    </div>
  )
}
