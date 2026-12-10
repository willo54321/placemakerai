'use client'

import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Copy, Loader2, Mail, X } from 'lucide-react'
import { toast } from 'sonner'
import { ModalShell } from '@/components/ModalShell'
import { fetchJson } from '@/lib/fetch-json'
import type { MailboxRow, MailProvider } from '@/lib/mailbox-rules'

// Connecting a project inbox (info@…) so its emails are logged without CC'ing
// the project address: which address → sign in → what was found. Every email
// in it is brought in for everyone on the project to read. Only ever a project
// inbox: there is deliberately no way to connect someone's own.
// Hostinger mailboxes only for now — Gmail / Google Workspace and Microsoft
// 365 need their own sign-in (see MailProvider in src/lib/mailbox-rules.ts)
// and are turned away here with the CC address.

type Step = 'address' | 'unsupported' | 'signin' | 'reading' | 'done'

const PROVIDER_NAMES: Record<Exclude<MailProvider, 'hostinger' | 'unknown'>, string> = {
  google: 'Gmail / Google Workspace',
  microsoft: 'Microsoft 365 / Outlook',
}

/** One sync request reads for ~40s at most; a large mailbox takes a few. */
const MAX_ROUNDS = 8

interface SyncResult {
  ingested: number
  more: boolean
  busy?: boolean
  error?: string | null
}

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/** What the first read found, for the last step. */
function resultLine(logged: number, unfinished: boolean, readBefore: boolean): string {
  if (logged > 0) {
    const count = `${logged} ${logged === 1 ? 'email' : 'emails'}`
    return `${count} added to the Enquiries tab${unfinished ? ' so far. The rest are picked up automatically.' : '.'}`
  }
  if (unfinished) return 'Nothing found so far. The rest of the mailbox is read automatically.'
  // Connected before (a new password, say): what it held is already here.
  if (readBefore) return 'Nothing new since it was last read. New emails are picked up automatically.'
  return 'There is nothing to bring in yet. New emails are picked up automatically.'
}

export function ConnectInboxModal({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const api = `/api/projects/${projectId}/mailboxes`

  const [step, setStep] = useState<Step>('address')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [provider, setProvider] = useState<MailProvider>('unknown')
  const [logAddress, setLogAddress] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [logged, setLogged] = useState(0)
  const [readError, setReadError] = useState<string | null>(null)
  const [unfinished, setUnfinished] = useState(false)
  const [readBefore, setReadBefore] = useState(false)

  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const address = email.trim().toLowerCase()

  const checkAddress = async () => {
    setBusy(true)
    setError(null)
    try {
      const found = await fetchJson<{ provider: MailProvider; logAddress: string | null }>(`${api}/detect`, post({ email: address }))
      if (!alive.current) return
      setProvider(found.provider)
      setLogAddress(found.logAddress)
      setStep(found.provider === 'hostinger' ? 'signin' : 'unsupported')
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  // The first read of the mailbox, a request at a time so the count can be
  // shown as it grows. Closing the dialog doesn't lose anything: the next
  // open of the Stakeholders tab carries on from where this stopped.
  const readMailbox = async (mailboxId: string) => {
    let total = 0
    let more = true
    try {
      for (let round = 0; round < MAX_ROUNDS && more && alive.current; round++) {
        const result = await fetchJson<SyncResult>(`${api}/sync`, post({ mailboxId }))
        total += result.ingested
        if (alive.current) setLogged(total)
        if (result.error) {
          if (alive.current) setReadError(result.error)
          more = false
        } else if (result.busy) {
          await new Promise(resolve => setTimeout(resolve, 2000))
        } else {
          more = result.more
        }
      }
    } catch (e) {
      if (alive.current) setReadError((e as Error).message)
      more = false
    }
    queryClient.invalidateQueries({ queryKey: ['mailboxes', projectId] })
    if (total > 0) {
      queryClient.invalidateQueries({ queryKey: ['stakeholders', projectId] })
      queryClient.invalidateQueries({ queryKey: ['stakeholder', projectId] })
      queryClient.invalidateQueries({ queryKey: ['enquiries', projectId] })
    }
    if (!alive.current) return
    setUnfinished(more)
    setStep('done')
  }

  const signIn = async () => {
    setBusy(true)
    setError(null)
    try {
      const mailbox = await fetchJson<MailboxRow>(api, post({
        email: address,
        password,
        provider: 'hostinger',
        scope: 'all',
        sync: false,
      }))
      queryClient.invalidateQueries({ queryKey: ['mailboxes', projectId] })
      if (!alive.current) return
      setPassword('')
      setReadBefore(Boolean(mailbox.lastSyncAt))
      setStep('reading')
      void readMailbox(mailbox.id)
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  const copyLogAddress = () => {
    if (!logAddress) return
    navigator.clipboard.writeText(logAddress)
      .then(() => toast.success('Address copied'))
      .catch(() => toast.error('Could not copy'))
  }

  const header = (
    <div className="flex items-center justify-between">
      <h3 className="font-semibold text-slate-900">Connect a project inbox</h3>
      <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close">
        <X size={18} />
      </button>
    </div>
  )

  return (
    <ModalShell onClose={onClose} label="Connect a project inbox">
      {step === 'address' && (
        <form onSubmit={e => { e.preventDefault(); if (address) checkAddress() }} className="p-5 space-y-4">
          {header}
          <div>
            <label htmlFor="connect-inbox-email" className="block text-sm font-medium text-slate-700 mb-1">
              Project inbox address
            </label>
            <input
              id="connect-inbox-email"
              autoFocus
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="input w-full"
              autoComplete="off"
              required
            />
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={busy || !address} className="btn-primary">
              {busy ? 'Checking…' : 'Continue'}
            </button>
          </div>
        </form>
      )}

      {step === 'unsupported' && (
        <div className="p-5 space-y-4">
          {header}
          <p className="text-sm text-slate-700">
            {provider === 'unknown' ? (
              <><strong className="font-medium">{address}</strong> doesn’t look like a Hostinger mailbox. Only Hostinger mailboxes can be connected at the moment.</>
            ) : (
              <><strong className="font-medium">{address}</strong> is a {PROVIDER_NAMES[provider as 'google' | 'microsoft']} mailbox. Those can’t be connected yet.</>
            )}
          </p>
          {logAddress && (
            <p className="flex items-center gap-1.5 flex-wrap text-sm text-slate-700">
              Until then, CC or BCC
              <button
                type="button"
                onClick={copyLogAddress}
                className="inline-flex items-center gap-1 font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                title="Copy address"
              >
                {logAddress}
                <Copy size={12} aria-hidden="true" />
              </button>
              on your emails to log them.
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1 flex-wrap">
            <button type="button" onClick={() => setStep('address')} className="btn-secondary">Use a different address</button>
            {provider === 'unknown' ? (
              <button type="button" onClick={() => setStep('signin')} className="btn-primary">It is a Hostinger mailbox</button>
            ) : (
              <button type="button" onClick={onClose} className="btn-primary">Close</button>
            )}
          </div>
        </div>
      )}

      {step === 'signin' && (
        <form onSubmit={e => { e.preventDefault(); if (password) signIn() }} className="p-5 space-y-4">
          {header}
          <div>
            <label htmlFor="connect-inbox-password" className="block text-sm font-medium text-slate-700 mb-1">
              Mailbox password for {address}
            </label>
            <input
              id="connect-inbox-password"
              autoFocus
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="input w-full"
              autoComplete="new-password"
              required
            />
            <p className="text-xs text-slate-500 mt-1">
              The password you use at mail.hostinger.com, not your Placemaker password. It is stored encrypted.
            </p>
          </div>
          <ul className="text-sm text-slate-600 space-y-1.5 list-disc pl-5">
            <li>Every email in its Inbox and Sent folders from the last 3 months onwards is brought into this project’s Enquiries tab, and the last 12 months of emails with people in the stakeholder register. Newsletters and automatic replies are left out.</li>
            <li>Everyone with access to this project can read them. Emails with a stakeholder are also added to that stakeholder’s log.</li>
            <li>Emails written in the Enquiries tab are sent from this address, and a copy of each is saved in its Sent folder.</li>
            <li>Nothing else in the mailbox is changed, and it can be disconnected in Settings at any time.</li>
          </ul>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => { setError(null); setStep('address') }} className="btn-secondary" disabled={busy}>Back</button>
            <button type="submit" disabled={busy || !password} className="btn-primary">
              {busy ? 'Signing in…' : 'Connect inbox'}
            </button>
          </div>
        </form>
      )}

      {step === 'reading' && (
        <div className="p-5 space-y-4">
          {header}
          <div className="flex items-center gap-3 py-4" role="status">
            <Loader2 size={20} className="animate-spin text-green-600 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-slate-900">Signed in. Reading the mailbox…</p>
              {logged > 0 && (
                <p className="text-sm text-slate-500">{logged} {logged === 1 ? 'email' : 'emails'} logged so far</p>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="p-5 space-y-4">
          {header}
          <div className="flex items-start gap-3" role="status">
            <CheckCircle2 size={20} className="text-green-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-900">{address} is connected</p>
              {readError ? (
                <p className="text-sm text-red-600">{readError} It will be tried again automatically.</p>
              ) : (
                <p className="text-sm text-slate-600">{resultLine(logged, unfinished, readBefore)}</p>
              )}
            </div>
          </div>
          <div className="flex justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-primary">Done</button>
          </div>
        </div>
      )}
    </ModalShell>
  )
}

const dismissedKey = (projectId: string) => `placemaker:connect-inbox-dismissed:${projectId}`

function wasDismissed(projectId: string): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(dismissedKey(projectId)) === '1'
  } catch {
    return false
  }
}

/**
 * The nudge on the Stakeholders tab to connect a project inbox. Renders
 * nothing when mailboxes can't be connected on this server, once the project
 * has one connected, or after the viewer dismisses it (remembered in this
 * browser; the flow stays available in Settings).
 */
export function ConnectInboxPrompt({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState(() => wasDismissed(projectId))

  const { data } = useQuery<{ available: boolean; mailboxes: unknown[] }>({
    queryKey: ['mailboxes', projectId],
    queryFn: () => fetchJson(`/api/projects/${projectId}/mailboxes`),
  })

  const dismiss = () => {
    setDismissed(true)
    try {
      window.localStorage.setItem(dismissedKey(projectId), '1')
    } catch {
      // Private browsing: it comes back next visit, which is fine.
    }
  }

  const show = Boolean(data?.available) && !dismissed && data?.mailboxes.length === 0

  return (
    <>
      {show && (
        <div className="flex items-center justify-between gap-3 flex-wrap rounded-lg border border-green-200 bg-green-50 px-4 py-3">
          <p className="flex items-center gap-2 text-sm text-slate-700">
            <Mail size={16} className="text-green-700 shrink-0" aria-hidden="true" />
            Connect a project inbox to log emails with stakeholders automatically.
          </p>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setOpen(true)} className="btn-primary text-sm">Connect inbox</button>
            <button
              type="button"
              onClick={dismiss}
              className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"
              aria-label="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
      {open && <ConnectInboxModal projectId={projectId} onClose={() => setOpen(false)} />}
    </>
  )
}
