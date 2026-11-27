'use client'

import { Fragment, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ArrowRight } from 'lucide-react'
import { fetchJson } from '@/lib/fetch-json'
import { StanceBar, STANCE_COLORS } from './PlotComparison'
import { pct, ResponseText, responseDetails } from './report-ui'

export interface TableTheme {
  name: string
  count: number
  sampleQuotes: string[]
  sentimentBreakdown?: { positive: number; negative: number; neutral: number }
}

type Item = { id: string; type: 'pin' | 'form' | 'enquiry'; content: string; createdAt: string }
type Assignment = { id: string; sentiment: 'positive' | 'negative' | 'neutral'; themeIds: number[] }
type Workspace = { analysis: { taxonomy?: Array<{ name: string; description?: string }>; assignments?: Assignment[] } | null; items: Item[] }

const SOURCE: Record<Item['type'], string> = { pin: 'Map comment', form: 'Survey', enquiry: 'Enquiry' }
const DOT: Record<Assignment['sentiment'], string> = { positive: STANCE_COLORS.support, neutral: STANCE_COLORS.neutral, negative: STANCE_COLORS.object }
const SHOWN = 3

/**
 * The themes, ranked: how many responses raise each, how they lean, whether it
 * is a material planning consideration — and, opened, the responses
 * themselves, so every figure can be checked against what people wrote.
 */
export function ThemesTable({
  projectId,
  themes,
  totalFeedback,
  materialThemes,
  nonMaterialThemes,
  onShowAll,
}: {
  projectId: string
  themes: TableTheme[]
  totalFeedback: number
  materialThemes?: Set<string>
  nonMaterialThemes?: Set<string>
  onShowAll: (themeName: string) => void
}) {
  const [open, setOpen] = useState<string | null>(themes[0]?.name ?? null)
  const { data } = useQuery<Workspace>({
    queryKey: ['analytics-workspace', projectId],
    queryFn: () => fetchJson(`/api/projects/${projectId}/analytics/workspace`),
    staleTime: 60_000,
  })

  const taxonomy = useMemo(() => data?.analysis?.taxonomy ?? [], [data])
  const byTheme = useMemo(() => {
    const items = new Map((data?.items ?? []).map(i => [i.id, i]))
    const themeCount = new Map((data?.analysis?.assignments ?? []).map(a => [a.id, a.themeIds.length]))
    const out = new Map<string, Array<Item & { sentiment: Assignment['sentiment'] }>>()
    for (const a of data?.analysis?.assignments ?? []) {
      const item = items.get(a.id)
      if (!item) continue
      for (const t of a.themeIds) {
        const name = taxonomy[t]?.name
        if (!name) continue
        if (!out.has(name)) out.set(name, [])
        out.get(name)!.push({ ...item, sentiment: a.sentiment })
      }
    }
    // Most recent first; prefer responses that are about this theme alone,
    // which read as the clearest examples of it.
    const solo = (id: string) => Number(themeCount.get(id) === 1)
    out.forEach(list => list.sort((a, b) => solo(b.id) - solo(a.id) || +new Date(b.createdAt) - +new Date(a.createdAt)))
    return out
  }, [data, taxonomy])

  const weight = (name: string) =>
    materialThemes?.has(name) ? 'Material' : nonMaterialThemes?.has(name) ? 'Not material' : '—'
  const sorted = [...themes].sort((a, b) => b.count - a.count)

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/60 text-left text-xs font-medium text-slate-500">
            <th className="py-2.5 pl-5 pr-3 text-xs font-medium text-slate-500">Theme</th>
            <th className="w-28 px-3 py-2.5 text-right text-xs font-medium text-slate-500">Responses</th>
            <th className="hidden w-64 px-3 py-2.5 text-xs font-medium text-slate-500 md:[display:table-cell]">Support · neutral · object</th>
            <th className="hidden w-36 whitespace-nowrap px-3 py-2.5 text-xs font-medium text-slate-500 lg:[display:table-cell]">Planning weight</th>
            <th className="w-10 py-2.5 pr-4" aria-label="Expand" />
          </tr>
        </thead>
        <tbody>
          {sorted.map(t => {
            const sb = t.sentimentBreakdown
            const isOpen = open === t.name
            const description = taxonomy.find(x => x.name === t.name)?.description
            const examples = byTheme.get(t.name) ?? []
            return (
              <Fragment key={t.name}>
                <tr
                  className={`cursor-pointer border-b border-slate-100 align-middle transition-colors hover:bg-slate-50 ${isOpen ? 'bg-slate-50' : ''}`}
                  onClick={() => setOpen(isOpen ? null : t.name)}
                  aria-expanded={isOpen}
                >
                  <td className="py-3 pl-5 pr-3">
                    <div className="font-medium text-slate-900">{t.name}</div>
                    {description && <div className="mt-0.5 line-clamp-1 text-xs text-slate-500">{description}</div>}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    <span className="font-semibold text-slate-900">{t.count}</span>
                    <span className="ml-1.5 text-xs text-slate-400">{pct(t.count, totalFeedback)}%</span>
                  </td>
                  <td className="hidden px-3 py-3 md:[display:table-cell]">
                    {sb ? (
                      <div className="flex items-center gap-3">
                        <div className="flex-1"><StanceBar support={sb.positive} neutral={sb.neutral} object={sb.negative} /></div>
                        <span className="w-20 text-right text-xs tabular-nums text-slate-500">{sb.positive} · {sb.neutral} · {sb.negative}</span>
                      </div>
                    ) : <span className="text-xs text-slate-400">—</span>}
                  </td>
                  <td className="hidden px-3 py-3 text-slate-600 lg:[display:table-cell]">{weight(t.name)}</td>
                  <td className="py-3 pr-4 text-right">
                    <ChevronDown size={16} className={`inline text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </td>
                </tr>
                {isOpen && (
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <td colSpan={5} className="px-5 pb-5 pt-1">
                      <ul className="divide-y divide-slate-200/70 rounded-lg border border-slate-200 bg-white">
                        {(examples.length > 0
                          ? examples.slice(0, SHOWN).map(e => (
                              <li key={e.id} className="flex gap-3 px-4 py-3">
                                <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full" style={{ background: DOT[e.sentiment] }} aria-hidden="true" />
                                <div className="min-w-0">
                                  <ResponseText type={e.type} content={e.content} clamp />
                                  <p className="mt-1 text-xs text-slate-400">
                                    {[SOURCE[e.type], new Date(e.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), responseDetails(e.type, e.content)].filter(Boolean).join(' · ')}
                                  </p>
                                </div>
                              </li>
                            ))
                          : t.sampleQuotes.slice(0, SHOWN).map((q, i) => (
                              <li key={i} className="px-4 py-3 text-slate-700">{q}</li>
                            )))}
                      </ul>
                      <button
                        onClick={() => onShowAll(t.name)}
                        className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
                      >
                        All {t.count} responses on {t.name.toLowerCase()}
                        <ArrowRight size={14} />
                      </button>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
