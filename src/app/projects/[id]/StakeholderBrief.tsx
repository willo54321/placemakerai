'use client'

import { useState } from 'react'
import { RefreshCw, X, Copy, CalendarPlus, FileDown } from 'lucide-react'
import { toast } from 'sonner'
import { Spinner } from '@/components/Spinner'
import { EstimatedProgress } from '@/components/EstimatedProgress'
import type { StakeholderBrief as Brief, BriefRef } from '@/lib/stakeholder-brief'
import { downloadBriefPdf } from '@/lib/brief-pdf'

const STATUS: Record<'done' | 'outstanding' | 'unclear', { label: string; className: string }> = {
  done: { label: 'Done', className: 'bg-green-50 text-green-700' },
  outstanding: { label: 'Outstanding', className: 'bg-amber-50 text-amber-700' },
  unclear: { label: 'Unclear', className: 'bg-slate-100 text-slate-600' },
}

const short = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

function Refs({ refs, onRef }: { refs: BriefRef[]; onRef: (ref: BriefRef) => void }) {
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-baseline">
      {refs.map(r => (
        <button
          key={r.kind + r.id}
          onClick={() => onRef(r)}
          title={r.kind === 'enquiry' ? `Open the email thread: ${r.title}` : `Show in the log: ${r.title}`}
          className="rounded bg-slate-100 px-1.5 text-[11px] font-medium tabular-nums text-slate-500 hover:bg-green-100 hover:text-green-800"
        >
          {short(r.date)}
        </button>
      ))}
    </span>
  )
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h5 className="text-xs font-semibold text-slate-900">{title}</h5>
      <div className="mt-1.5">{children}</div>
    </div>
  )
}

function asText(name: string, b: Brief): string {
  const list = (items: string[]) => items.map(i => `- ${i}`).join('\n')
  return [
    `Meeting brief: ${name}`,
    '',
    b.overview,
    b.raised.length ? `\nWhat they've raised\n${list(b.raised.map(r => r.text))}` : '',
    b.commitments.length ? `\nWhat the team has promised\n${list(b.commitments.map(c => `${c.text} (${STATUS[c.status].label.toLowerCase()})`))}` : '',
    b.openItems.length ? `\nStill open\n${list(b.openItems.map(o => o.text))}` : '',
  ].filter(Boolean).join('\n')
}

/**
 * The meeting brief for one stakeholder: where things stand, what they've
 * raised, what was promised and whether it happened, what's still open —
 * each point linked to the log entries it comes from. Downloadable as a
 * PlaceMaker AI–branded PDF.
 */
export function StakeholderBriefPanel({
  name,
  brief,
  loading,
  error,
  entryCount,
  isAdmin,
  onRefresh,
  onClose,
  onRef,
  onLogMeeting,
}: {
  name: string
  brief: Brief | undefined
  loading: boolean
  error: Error | null
  entryCount: number
  isAdmin: boolean
  onRefresh: () => void
  onClose: () => void
  onRef: (ref: BriefRef) => void
  onLogMeeting: () => void
}) {
  const [exporting, setExporting] = useState(false)
  const exportPdf = async (b: Brief) => {
    setExporting(true)
    try { await downloadBriefPdf(b) } catch { toast.error('Could not create the PDF') } finally { setExporting(false) }
  }
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-900">Meeting brief</h4>
          {brief && !loading && (
            <p className="text-xs text-slate-400">
              From {brief.entriesRead} log {brief.entriesRead === 1 ? 'entry' : 'entries'} · {new Date(brief.generatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {brief && !loading && (
            <>
              <button
                onClick={() => exportPdf(brief)}
                disabled={exporting}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                title="Download as PDF"
              >
                {exporting ? <Spinner size="sm" /> : <FileDown size={14} />} PDF
              </button>
              <button
                onClick={() => { navigator.clipboard.writeText(asText(name, brief)).then(() => toast.success('Brief copied')) }}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Copy brief" title="Copy brief"
              >
                <Copy size={14} />
              </button>
              <button
                onClick={onRefresh}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Prepare again" title="Prepare again"
              >
                <RefreshCw size={14} />
              </button>
            </>
          )}
          <button onClick={onClose} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close brief">
            <X size={15} />
          </button>
        </div>
      </div>

      {loading && (
        <div className="px-4 py-5">
          <EstimatedProgress
            label={`Preparing the brief from ${entryCount} log ${entryCount === 1 ? 'entry' : 'entries'}`}
            expectedSeconds={Math.min(45, 12 + entryCount * 0.4)}
          />
        </div>
      )}

      {!loading && error && (
        <div className="px-4 py-4 text-sm text-slate-600">
          {error.message}
          <button onClick={onRefresh} className="ml-2 font-medium text-green-700 hover:underline">Try again</button>
        </div>
      )}

      {!loading && brief && (
        <div className="space-y-4 px-4 py-4 text-sm leading-6 text-slate-700">
          <p>{brief.overview}</p>

          {brief.raised.length > 0 && (
            <Block title="What they’ve raised">
              <ul className="space-y-1.5">
                {brief.raised.map((r, i) => (
                  <li key={i} className="flex gap-2"><span className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" /><span>{r.text}<Refs refs={r.refs} onRef={onRef} /></span></li>
                ))}
              </ul>
            </Block>
          )}

          {brief.commitments.length > 0 && (
            <Block title="What the team has promised">
              <ul className="space-y-1.5">
                {brief.commitments.map((c, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className={`mt-0.5 shrink-0 rounded px-1.5 text-[11px] font-medium leading-5 ${STATUS[c.status].className}`}>{STATUS[c.status].label}</span>
                    <span>{c.text}<Refs refs={c.refs} onRef={onRef} /></span>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {brief.openItems.length > 0 && (
            <Block title="Still open">
              <ul className="space-y-1.5">
                {brief.openItems.map((o, i) => (
                  <li key={i} className="flex gap-2"><span className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-amber-500" /><span>{o.text}<Refs refs={o.refs} onRef={onRef} /></span></li>
                ))}
              </ul>
            </Block>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <p className="text-xs text-slate-400">Prepared by AI from this record only. Dates link to the entries each point comes from.</p>
            {isAdmin && (
              <button onClick={onLogMeeting} className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700 hover:underline">
                <CalendarPlus size={14} /> Log the meeting afterwards
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
