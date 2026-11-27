import type { ReactNode } from 'react'
import { STANCE_COLORS } from './PlotComparison'

// Shared building blocks for the analysis pages: plain, report-like sections —
// type and data first, one colour system (support / neutral / object), no
// decorative icons.

export function Section({ title, action, children, id }: { title: string; action?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-6">
      <div className="mb-3 flex items-end justify-between gap-4">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

export type Stat = { label: string; value: ReactNode; detail?: ReactNode; color?: string }

/** One row of figures in a single panel, divided by hairlines. */
export function StatStrip({ stats, footer }: { stats: Stat[]; footer?: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="grid grid-cols-2 divide-slate-100 sm:grid-cols-4 sm:divide-x lg:flex">
        {stats.map(s => (
          <div key={s.label} className="flex-1 px-5 py-4">
            <div className="flex items-center gap-1.5 text-sm text-slate-500">
              {s.color && <span className="h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden="true" />}
              {s.label}
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{s.value}</div>
            {s.detail && <div className="mt-0.5 text-xs tabular-nums text-slate-400">{s.detail}</div>}
          </div>
        ))}
      </div>
      {footer && <div className="border-t border-slate-100 px-5 py-3">{footer}</div>}
    </div>
  )
}

export function StanceLegend({ labels = ['Support', 'Neutral', 'Object'] }: { labels?: [string, string, string] | string[] }) {
  const colors = [STANCE_COLORS.support, STANCE_COLORS.neutral, STANCE_COLORS.object]
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
      {labels.map((l, i) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: colors[i] }} aria-hidden="true" />
          {l}
        </span>
      ))}
    </div>
  )
}

export const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0)

// Survey responses reach the analysis as "Question: answer. Question: answer"
// (collectFeedback). Split them back into pairs for display; null when the text
// doesn't follow that shape.
export function splitFormAnswers(content: string): Array<{ label: string; value: string }> | null {
  const parts = content.split(/\.\s+(?=[^.:?]{2,120}\??:\s)/)
  const pairs = parts.map(p => {
    const m = p.match(/^([^:]{2,120}?):\s([\s\S]*)$/)
    return m ? { label: m[1].trim(), value: m[2].trim().replace(/\.+$/, '') } : null
  })
  return pairs.every(Boolean) ? (pairs as Array<{ label: string; value: string }>) : null
}

// Respondent details rather than answers: shown beside the source, not read as feedback.
const DETAIL_FIELD = /^(post\s?code|ward|age( group| range)?|gender)\b/i

/** A response as people should read it: survey answers under their questions, details aside. */
export function ResponseText({ type, content, clamp = false }: { type: string; content: string; clamp?: boolean }) {
  const pairs = type === 'form' ? splitFormAnswers(content) : null
  if (!pairs) return <p className={`text-slate-700 ${clamp ? 'line-clamp-3' : ''}`}>{content}</p>
  const answers = pairs.filter(p => !DETAIL_FIELD.test(p.label))
  return (
    <div className={`space-y-1 ${clamp ? 'line-clamp-4' : ''}`}>
      {answers.map((p, i) => (
        <p key={i} className="text-slate-700">
          <span className="text-slate-400">{p.label} </span>
          {p.value}
        </p>
      ))}
    </div>
  )
}

/** Respondent details (postcode etc.) pulled out of a survey response, for the meta line. */
export function responseDetails(type: string, content: string): string {
  const pairs = type === 'form' ? splitFormAnswers(content) : null
  return pairs ? pairs.filter(p => DETAIL_FIELD.test(p.label)).map(p => p.value).join(' · ') : ''
}
