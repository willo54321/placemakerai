'use client'

import { useState, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { Save, Trash2, AlertTriangle, FileUp, FileText, ImageUp, RefreshCw, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissions, useProjectPermissions } from '@/hooks/usePermissions'
import { prepareLogo } from '@/lib/project-logo'
import { uploadImage } from '@/lib/upload-file'
import type { MailboxRow, MailboxScope } from '@/lib/mailbox-rules'
import { ConnectInboxModal } from './ConnectInboxModal'

interface Project {
  id: string
  name: string
  description: string | null
  status?: 'LIVE' | 'CLOSED' | 'ARCHIVED'
  latitude: number | null
  longitude: number | null
  mapZoom: number | null
  embedEnabled: boolean
  emailLocalPart?: string | null
  logoUrl?: string | null
  createdAt: string
  updatedAt: string
  _count?: {
    mapMarkers: number
    feedbackForms: number
  }
  _emailDomain?: string | null
}

interface SettingsTabProps {
  projectId: string
  project: Project
  /** Project ADMIN (or super admin) — the API accepts settings writes from both. */
  isAdmin?: boolean
}

export function SettingsTab({ projectId, project, isAdmin }: SettingsTabProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  // Deleting a project stays super-admin-only; editing it follows the project role.
  const { canDeleteProject } = usePermissions()
  const { canEditProject: canEdit } = useProjectPermissions(undefined, isAdmin)

  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description || '')
  const [status, setStatus] = useState(project.status || 'LIVE')
  const [emailLocalPart, setEmailLocalPart] = useState(project.emailLocalPart || '')
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')

  const updateProject = useMutation({
    mutationFn: (data: { name: string; description: string; status: string; emailLocalPart: string | null }) =>
      fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }).then(async r => {
        const json = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(json.error || 'Failed to save settings')
        return json
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      toast.success('Settings saved successfully')
    },
    onError: (e: Error) => {
      toast.error(e.message || 'Failed to save settings')
    },
  })

  const deleteProject = useMutation({
    mutationFn: () =>
      fetch(`/api/projects/${projectId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      toast.success('Project deleted')
      router.push('/')
    },
    onError: () => {
      toast.error('Failed to delete project')
    },
  })

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    updateProject.mutate({
      name: name.trim(),
      description: description.trim(),
      status,
      emailLocalPart: emailLocalPart || null,
    })
  }

  const handleDelete = () => {
    if (deleteConfirmText === project.name) {
      deleteProject.mutate()
    }
  }

  const hasChanges = name !== project.name ||
    description !== (project.description || '') ||
    status !== (project.status || 'LIVE') ||
    emailLocalPart !== (project.emailLocalPart || '')

  const emailDomain = project._emailDomain

  return (
    <div className="space-y-8">
      {/* General Settings */}
      <section className="card p-6">
        <h3 className="text-lg font-semibold text-slate-900 mb-4">General Settings</h3>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="project-name" className="label">
              Project Name <span className="label-required" aria-hidden="true"></span>
            </label>
            <input
              id="project-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input w-full"
              placeholder="Enter project name"
              disabled={!canEdit}
              required
            />
          </div>

          <div>
            <label htmlFor="project-description" className="label">
              Description
            </label>
            <textarea
              id="project-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input w-full min-h-[100px] resize-y"
              placeholder="Enter project description"
              disabled={!canEdit}
              rows={3}
            />
            <p className="text-xs text-slate-500 mt-1">
              Say what is being proposed and where. The AI analysis reads this to judge whether a
              response supports or objects.
            </p>
          </div>

          <div>
            <label htmlFor="project-status" className="label">
              Status
            </label>
            <select
              id="project-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as 'LIVE' | 'CLOSED' | 'ARCHIVED')}
              className="input w-full"
              disabled={!canEdit}
            >
              <option value="LIVE">Live — consultation open, accepting feedback</option>
              <option value="CLOSED">Closed — consultation ended, still analysing</option>
              <option value="ARCHIVED">Archived — filed away</option>
            </select>
            <p className="text-xs text-slate-500 mt-1">
              Shown as the status pill on the projects list. Closed and archived projects stop accepting
              public submissions, and archived projects move off the main projects list to its Archived
              view. Whether the embed is shown at all is controlled in Website settings.
            </p>
          </div>

          <div>
            <label htmlFor="project-email-local-part" className="label">
              Sending Address
            </label>
            <div className="flex items-center">
              <input
                id="project-email-local-part"
                type="text"
                value={emailLocalPart}
                onChange={(e) =>
                  setEmailLocalPart(
                    e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 64)
                  )
                }
                className="input w-full rounded-r-none"
                placeholder="projectname"
                disabled={!canEdit}
              />
              <span className="input w-auto shrink-0 rounded-l-none border-l-0 bg-slate-50 text-slate-500 select-none">
                @{emailDomain || '…'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {emailLocalPart && emailDomain ? (
                <>Mailing-list emails and enquiry replies send from{' '}
                  <span className="font-medium text-slate-700">
                    {name.trim() || project.name} &lt;{emailLocalPart}@{emailDomain}&gt;
                  </span>. Replies go to the sending admin&apos;s email.</>
              ) : (
                <>Leave blank to send mailing-list emails and enquiry replies from the platform address.</>
              )}
            </p>
          </div>

          {canEdit && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!hasChanges || updateProject.isPending || !name.trim()}
                className="btn-primary"
              >
                <Save size={18} aria-hidden="true" />
                {updateProject.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}
        </form>
      </section>

      <ClientLogoSection projectId={projectId} logoUrl={project.logoUrl ?? null} canEdit={canEdit} />

      {canEdit && <ConnectedMailboxesSection projectId={projectId} />}

      {/* Project Info */}
      <section className="card p-6">
        <h3 className="text-lg font-semibold text-slate-900 mb-4">Project Information</h3>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-slate-500">Project ID</dt>
            <dd className="text-slate-900 font-mono">{project.id}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Created</dt>
            <dd className="text-slate-900">
              {new Date(project.createdAt).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Last Updated</dt>
            <dd className="text-slate-900">
              {new Date(project.updatedAt).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Map Embed</dt>
            <dd className="text-slate-900">
              {project.embedEnabled ? (
                <span className="badge-green">Enabled</span>
              ) : (
                <span className="badge-gray">Disabled</span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      {/* Data export */}
      <section className="card p-6">
        <h3 className="text-lg font-semibold text-slate-900 mb-1">Data Export</h3>
        <p className="text-sm text-slate-500 mb-4">
          Exports are recorded in the audit log.
        </p>
        <div className="flex flex-wrap gap-3">
          <a
            href={`/api/projects/${projectId}/export?format=json`}
            className="btn-secondary text-sm"
            download
          >
            Full export (JSON)
          </a>
          <a
            href={`/api/projects/${projectId}/export?format=csv`}
            className="btn-secondary text-sm"
            download
          >
            Feedback spreadsheet (CSV)
          </a>
        </div>
      </section>

      {/* Word report templates */}
      <ReportTemplatesSection projectId={projectId} />

      {/* Danger Zone */}
      {canDeleteProject && (
        <section className="card p-6 border-red-200 bg-red-50">
          <h3 className="text-lg font-semibold text-red-900 mb-2">Danger Zone</h3>
          <p className="text-sm text-red-700 mb-4">
            Once you delete a project, there is no going back. This will permanently delete the project
            and all associated data including map markers, forms, and feedback.
          </p>

          {!showDeleteConfirm ? (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="btn-danger"
            >
              <Trash2 size={18} aria-hidden="true" />
              Delete Project
            </button>
          ) : (
            <div className="bg-white border border-red-200 rounded-lg p-4 space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="text-red-600 flex-shrink-0 mt-0.5" size={20} />
                <div>
                  <p className="font-medium text-red-900">Are you absolutely sure?</p>
                  <p className="text-sm text-red-700 mt-1">
                    This action cannot be undone. Please type <strong>{project.name}</strong> to confirm.
                  </p>
                </div>
              </div>

              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                className="input w-full"
                placeholder="Type project name to confirm"
                aria-label="Type project name to confirm deletion"
              />

              <div className="flex gap-3">
                <button
                  onClick={handleDelete}
                  disabled={deleteConfirmText !== project.name || deleteProject.isPending}
                  className="btn-danger"
                >
                  <Trash2 size={18} aria-hidden="true" />
                  {deleteProject.isPending ? 'Deleting...' : 'Delete Project'}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteConfirm(false)
                    setDeleteConfirmText('')
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

const TEMPLATE_KIND_LABELS: Record<string, string> = {
  stakeholders: 'Stakeholder engagement',
  feedback: 'Feedback report',
}

// The client's logo: uploaded, redrawn as a trimmed PNG in the browser, then
// saved on the project straight away (no Save Changes step).
function ClientLogoSection({ projectId, logoUrl, canEdit }: { projectId: string; logoUrl: string | null; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)

  const save = useMutation({
    mutationFn: async (file: File | null) => {
      const url = file ? await uploadImage(await prepareLogo(file), 'logo.png', `logos/${projectId}`) : null
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logoUrl: url }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Failed to save the logo')
      return url
    },
    onSuccess: (url) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      toast.success(url ? 'Logo saved' : 'Logo removed')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to save the logo'),
    onSettled: () => { if (fileRef.current) fileRef.current.value = '' },
  })

  return (
    <section className="card p-6">
      <h3 className="text-lg font-semibold text-slate-900 mb-4">Client Logo</h3>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-48 items-center justify-center rounded-lg border border-slate-200 bg-white p-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="Client logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-sm text-slate-400">No logo</span>
          )}
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={save.isPending}
              className="btn-secondary text-sm"
            >
              <ImageUp size={16} aria-hidden="true" />
              {save.isPending ? 'Saving…' : logoUrl ? 'Replace logo' : 'Upload logo'}
            </button>
            {logoUrl && (
              <button
                type="button"
                onClick={() => save.mutate(null)}
                disabled={save.isPending}
                className="btn-secondary text-sm text-red-700"
              >
                <Trash2 size={16} aria-hidden="true" />
                Remove
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              aria-label="Client logo file"
              onChange={e => { const f = e.target.files?.[0]; if (f) save.mutate(f) }}
            />
          </div>
        )}
      </div>
      <p className="text-sm text-slate-500 mt-3">
        Appears on the project overview, the projects list, meeting brief PDFs and the SCI cover. Not shown on public embeds.
      </p>
    </section>
  )
}

// Company .docx templates for branded Word exports. The newest template of
// each kind is the one the Export Word buttons use.
function ReportTemplatesSection({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploadKind, setUploadKind] = useState('stakeholders')

  const { data: templates } = useQuery({
    queryKey: ['report-templates', projectId],
    queryFn: () => fetch(`/api/projects/${projectId}/report-templates`).then(r => r.json()),
  })

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('kind', uploadKind)
      const res = await fetch(`/api/projects/${projectId}/report-templates`, { method: 'POST', body: formData })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || 'Upload failed')
      return body
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['report-templates', projectId] })
      toast.success('Template uploaded and validated')
    },
    onError: (err: Error) => toast.error(err.message),
    onSettled: () => { if (fileRef.current) fileRef.current.value = '' },
  })

  const remove = useMutation({
    mutationFn: async (templateId: string) => {
      const res = await fetch(`/api/projects/${projectId}/report-templates/${templateId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Delete failed')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['report-templates', projectId] })
      toast.success('Template deleted')
    },
    onError: () => toast.error('Failed to delete template'),
  })

  return (
    <section className="card p-6">
      <h3 className="text-lg font-semibold text-slate-900 mb-1">Word Report Templates</h3>
      <p className="text-sm text-slate-500 mb-4">
        Upload your company&apos;s .docx template and exports come out in your branding. Start from a
        starter template — restyle it in Word, keep the {'{tags}'}, and upload it here.
      </p>
      <div className="flex flex-wrap gap-3 mb-4">
        <a href="/report-templates/stakeholder-engagement-starter.docx" className="btn-secondary text-sm" download>
          <FileText size={16} aria-hidden="true" /> Stakeholder starter template
        </a>
        <a href="/report-templates/feedback-report-starter.docx" className="btn-secondary text-sm" download>
          <FileText size={16} aria-hidden="true" /> Feedback starter template
        </a>
      </div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <select
          value={uploadKind}
          onChange={e => setUploadKind(e.target.value)}
          className="p-2 border border-slate-300 rounded-lg text-sm"
          aria-label="Template type"
        >
          <option value="stakeholders">Stakeholder engagement</option>
          <option value="feedback">Feedback report</option>
        </select>
        <button
          onClick={() => fileRef.current?.click()}
          disabled={upload.isPending}
          className="btn-secondary text-sm"
        >
          <FileUp size={16} aria-hidden="true" />
          {upload.isPending ? 'Validating…' : 'Upload template (.docx)'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".docx"
          className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) upload.mutate(f) }}
        />
      </div>
      {(templates || []).length > 0 && (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
          {(templates as Array<{ id: string; name: string; kind: string; createdAt: string }>).map((t, i, arr) => {
            const isActive = arr.findIndex(x => x.kind === t.kind) === i
            return (
              <li key={t.id} className="flex items-center justify-between px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{t.name}</p>
                  <p className="text-xs text-slate-500">
                    {TEMPLATE_KIND_LABELS[t.kind] || t.kind} · {new Date(t.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {isActive && <span className="ml-2 text-green-700 font-medium">Active</span>}
                  </p>
                </div>
                <button
                  onClick={() => { if (confirm(`Delete template "${t.name}"?`)) remove.mutate(t.id) }}
                  className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                  aria-label={`Delete template ${t.name}`}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

const MAIL_PROVIDERS = [
  { id: 'hostinger', label: 'Hostinger', host: 'imap.hostinger.com' },
  { id: 'gmail', label: 'Gmail / Google Workspace', host: 'imap.gmail.com' },
  { id: 'other', label: 'Other', host: '' },
]

const MAILBOX_SCOPES: Array<{ value: MailboxScope; label: string }> = [
  { value: 'all', label: 'Every email (from the last 3 months, and stakeholder emails from the last 12)' },
  { value: 'stakeholders', label: 'Emails with people in the stakeholder register (from the last 12 months)' },
]

type ListedMailbox = Omit<MailboxRow, 'lastSyncAt' | 'createdAt'> & { lastSyncAt: string | null }

// Project inboxes read over IMAP, so their Inbox and Sent mail is logged in
// the enquiries inbox and the stakeholder log without CC'ing the project
// address. Emails written in the Enquiries tab can go out from one whose mail
// server Placemaker can send through (`canSend`). Not rendered when the server
// can't encrypt mailbox passwords.
function ConnectedMailboxesSection({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient()
  const key = ['mailboxes', projectId]
  const [provider, setProvider] = useState(MAIL_PROVIDERS[0].id)
  const [host, setHost] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [scope, setScope] = useState<MailboxScope>('all')
  const [connecting, setConnecting] = useState(false)

  const { data } = useQuery<{ available: boolean; mailboxes: ListedMailbox[] }>({
    queryKey: key,
    queryFn: () => fetch(`/api/projects/${projectId}/mailboxes`).then(r => r.json()),
    // A first sync runs after the mailbox is saved — keep looking until it lands.
    refetchInterval: query =>
      query.state.data?.mailboxes?.some(m => m.syncing || (!m.lastSyncAt && !m.lastError)) ? 4000 : false,
  })

  const send = async (path: string, method: string, body?: unknown) => {
    const res = await fetch(`/api/projects/${projectId}/mailboxes${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || 'Something went wrong')
    return json
  }
  const refreshLogs = () => {
    queryClient.invalidateQueries({ queryKey: key })
    queryClient.invalidateQueries({ queryKey: ['stakeholders', projectId] })
    queryClient.invalidateQueries({ queryKey: ['enquiries', projectId] })
  }

  const connect = useMutation({
    mutationFn: () => send('', 'POST', {
      email,
      password,
      host: MAIL_PROVIDERS.find(p => p.id === provider)?.host || host,
      scope,
    }),
    onSuccess: () => {
      setEmail('')
      setPassword('')
      queryClient.invalidateQueries({ queryKey: key })
      toast.success('Mailbox connected')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const sync = useMutation({
    mutationFn: async () => {
      let ingested = 0
      let failed = 0
      for (let round = 0; round < 6; round++) {
        const result = await send('/sync', 'POST', { force: true })
        ingested += result.ingested
        failed = result.failed
        if (!result.more) break
      }
      return { ingested, failed }
    },
    onSuccess: ({ ingested, failed }) => {
      refreshLogs()
      if (ingested) toast.success(`${ingested} new ${ingested === 1 ? 'email' : 'emails'} logged`)
      if (failed) toast.error(failed === 1 ? "A mailbox couldn't be read" : `${failed} mailboxes couldn't be read`)
      else if (!ingested) toast.success('Up to date')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const changeScope = useMutation({
    mutationFn: (vars: { id: string; scope: MailboxScope }) => send(`/${vars.id}`, 'PATCH', { scope: vars.scope }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
    onError: (e: Error) => toast.error(e.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => send(`/${id}`, 'DELETE'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key })
      toast.success('Mailbox disconnected')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (!data?.available) return null
  const mailboxes = data.mailboxes

  return (
    <section className="card p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold text-slate-900">Connected Mailboxes</h3>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setConnecting(true)} className="btn-secondary text-sm">
            <Mail size={16} aria-hidden="true" />
            Connect a project inbox
          </button>
          {mailboxes.length > 0 && (
            <button onClick={() => sync.mutate()} disabled={sync.isPending} className="btn-secondary text-sm">
              <RefreshCw size={16} aria-hidden="true" className={sync.isPending ? 'animate-spin' : undefined} />
              {sync.isPending ? 'Syncing…' : 'Sync now'}
            </button>
          )}
        </div>
      </div>
      {connecting && <ConnectInboxModal projectId={projectId} onClose={() => setConnecting(false)} />}

      {mailboxes.length > 0 && (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg mb-6">
          {mailboxes.map(m => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate">{m.email}</p>
                {m.connectedBy && <p className="text-xs text-slate-500">Connected by {m.connectedBy}</p>}
                {m.canSend && <p className="text-xs text-slate-500">Emails in the Enquiries tab can be sent from this address</p>}
                {m.lastError ? (
                  <p className="text-xs text-red-600">{m.lastError}</p>
                ) : (
                  <p className="text-xs text-slate-500">
                    {m.syncing || !m.lastSyncAt
                      ? 'Syncing…'
                      : `Last synced ${new Date(m.lastSyncAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={m.scope}
                  onChange={e => changeScope.mutate({ id: m.id, scope: e.target.value as MailboxScope })}
                  disabled={changeScope.isPending}
                  className="p-2 border border-slate-300 rounded-lg text-sm"
                  aria-label={`Emails logged from ${m.email}`}
                >
                  <option value="all">Every email</option>
                  <option value="stakeholders">Stakeholder emails</option>
                </select>
                <button
                  onClick={() => {
                    if (confirm(`Disconnect ${m.email}? Emails already logged are kept.`)) remove.mutate(m.id)
                  }}
                  className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                  aria-label={`Disconnect ${m.email}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={e => { e.preventDefault(); connect.mutate() }}
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        <div>
          <label htmlFor="mailbox-provider" className="label">Email provider</label>
          <select
            id="mailbox-provider"
            value={provider}
            onChange={e => setProvider(e.target.value)}
            className="input w-full"
          >
            {MAIL_PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
        {provider === 'other' ? (
          <div>
            <label htmlFor="mailbox-host" className="label">IMAP server</label>
            <input
              id="mailbox-host"
              value={host}
              onChange={e => setHost(e.target.value)}
              className="input w-full"
              placeholder="imap.example.com"
              autoComplete="off"
              required
            />
          </div>
        ) : <div className="hidden sm:block" />}
        <div>
          <label htmlFor="mailbox-email" className="label">Email address</label>
          <input
            id="mailbox-email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="input w-full"
            autoComplete="off"
            required
          />
        </div>
        <div>
          <label htmlFor="mailbox-password" className="label">Password</label>
          <input
            id="mailbox-password"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="input w-full"
            autoComplete="new-password"
            required
          />
          {provider === 'gmail' && (
            <p className="text-xs text-slate-500 mt-1">
              Google needs an app password here, not the account password.
            </p>
          )}
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="label">Emails to log</legend>
          <div className="space-y-1.5">
            {MAILBOX_SCOPES.map(option => (
              <label key={option.value} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="radio"
                  name="mailbox-scope"
                  checked={scope === option.value}
                  onChange={() => setScope(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="sm:col-span-2">
          <button type="submit" disabled={connect.isPending} className="btn-primary">
            {connect.isPending ? 'Checking sign-in…' : 'Connect mailbox'}
          </button>
        </div>
      </form>
    </section>
  )
}
