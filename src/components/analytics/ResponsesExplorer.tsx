'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchJson } from '@/lib/fetch-json'
import { ResponseText, responseDetails } from './report-ui'

interface ExplorerItem {
  id: string
  type: 'pin' | 'form' | 'enquiry'
  content: string
  createdAt: string
}

interface ExplorerAssignment {
  id: string
  sentiment: 'positive' | 'negative' | 'neutral'
  themeIds: number[]
}

interface WorkspacePayload {
  analysis: {
    taxonomy?: Array<{ name: string }>
    assignments?: ExplorerAssignment[]
  } | null
  items: ExplorerItem[]
}

const SOURCE_LABELS: Record<ExplorerItem['type'], string> = {
  pin: 'Map comment',
  form: 'Survey',
  enquiry: 'Enquiry',
}

const STANCE_DOT: Record<string, string> = {
  positive: '#16A34A',
  negative: '#DC2626',
  neutral: '#94A3B8',
}

const PAGE_SIZE = 20

/**
 * Every response, filterable by theme — themes come from the analysis
 * taxonomy and membership from the per-response assignments, so the counts
 * here match the charts above exactly.
 */
export function ResponsesExplorer({
  projectId,
  focusTheme,
  focusResponse,
}: {
  projectId: string
  /** Theme name selected elsewhere (e.g. the theme chart) — filters and scrolls here. */
  focusTheme?: string | null
  /**
   * A cited response to reveal — from a summary citation chip. The nonce
   * retriggers the scroll/flash when the same response is cited twice.
   */
  focusResponse?: { id: string; nonce: number } | null
}) {
  const [themeFilter, setThemeFilter] = useState<number | null>(null)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [flashId, setFlashId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const { data } = useQuery<WorkspacePayload>({
    queryKey: ['analytics-workspace', projectId],
    queryFn: () => fetchJson(`/api/projects/${projectId}/analytics/workspace`),
    staleTime: 60_000,
  })

  const items = useMemo(() => data?.items ?? [], [data])
  const taxonomy = data?.analysis?.taxonomy ?? []
  const assignments = useMemo(() => data?.analysis?.assignments ?? [], [data])

  const assignmentById = useMemo(
    () => new Map(assignments.map(a => [a.id, a])),
    [assignments]
  )

  const themeChips = useMemo(
    () =>
      taxonomy
        .map((theme, index) => ({
          index,
          name: theme.name,
          count: assignments.filter(a => a.themeIds.includes(index)).length,
        }))
        .filter(chip => chip.count > 0)
        .sort((a, b) => b.count - a.count),
    [taxonomy, assignments]
  )

  // A theme clicked elsewhere on the page filters this section and brings it
  // into view.
  const taxonomyKey = taxonomy.map(t => t.name).join('|')
  useEffect(() => {
    if (!focusTheme) return
    const index = taxonomy.findIndex(t => t.name === focusTheme)
    if (index === -1) return
    setThemeFilter(index)
    setLimit(PAGE_SIZE)
    containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTheme, taxonomyKey])

  const filtered = useMemo(() => {
    const sorted = [...items].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    if (themeFilter == null) return sorted
    return sorted.filter(item =>
      (assignmentById.get(item.id)?.themeIds ?? []).includes(themeFilter)
    )
  }, [items, themeFilter, assignmentById])

  // A citation clicked in the summary reveals its response: clear the filter,
  // extend the page far enough to include it, scroll to it, flash it.
  useEffect(() => {
    if (!focusResponse) return
    const sorted = [...items].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    const index = sorted.findIndex(item => item.id === focusResponse.id)
    if (index === -1) return
    setThemeFilter(null)
    setLimit(Math.max(PAGE_SIZE, Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE))
    setFlashId(focusResponse.id)
    const scrollTimer = setTimeout(() => {
      document
        .getElementById(`response-row-${focusResponse.id}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 60)
    const flashTimer = setTimeout(() => setFlashId(null), 2600)
    return () => {
      clearTimeout(scrollTimer)
      clearTimeout(flashTimer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusResponse?.id, focusResponse?.nonce, items])

  if (items.length === 0) return null

  return (
    <div className="card p-6 scroll-mt-6" ref={containerRef}>
      <div className="mb-4">
        <h3 className="text-base font-semibold text-slate-900">Responses</h3>
        <p className="text-sm text-slate-500">
          {themeFilter == null
            ? `All ${items.length.toLocaleString()} responses`
            : `${filtered.length.toLocaleString()} responses raising “${taxonomy[themeFilter]?.name}”`}
        </p>
      </div>

      {themeChips.length === 0 && (
        <p className="text-xs text-slate-400 bg-slate-50 rounded-lg px-3 py-2 mb-4">
          Theme filtering unlocks after the next analysis run — use Re-analyse above.
        </p>
      )}
      {themeChips.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            onClick={() => {
              setThemeFilter(null)
              setLimit(PAGE_SIZE)
            }}
            className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
              themeFilter == null
                ? 'bg-brand-600 border-brand-600 text-white'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            All themes
          </button>
          {themeChips.map(chip => (
            <button
              key={chip.index}
              onClick={() => {
                setThemeFilter(themeFilter === chip.index ? null : chip.index)
                setLimit(PAGE_SIZE)
              }}
              className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                themeFilter === chip.index
                  ? 'bg-brand-600 border-brand-600 text-white'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {chip.name}
              <span className={themeFilter === chip.index ? 'text-brand-100 ml-1.5' : 'text-slate-400 ml-1.5'}>
                {chip.count}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="divide-y divide-slate-100 border-t border-slate-100">
        {filtered.slice(0, limit).map(item => {
          const assignment = assignmentById.get(item.id)
          return (
            <div
              key={item.id}
              id={`response-row-${item.id}`}
              className={`py-3 flex items-start gap-3 transition-colors duration-700 rounded-lg ${
                flashId === item.id ? 'bg-brand-50 px-3 -mx-3' : ''
              }`}
            >
              <span
                className="w-2 h-2 rounded-full mt-1.5 flex-shrink-0"
                style={{ backgroundColor: STANCE_DOT[assignment?.sentiment ?? 'neutral'] }}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-0.5">
                  <span className="text-xs font-medium text-slate-500">
                    {SOURCE_LABELS[item.type]}
                  </span>
                  {(assignment?.themeIds ?? []).map(themeId => (
                    <span
                      key={themeId}
                      className="text-[11px] px-2 py-0.5 bg-slate-100 rounded-full text-slate-500"
                    >
                      {taxonomy[themeId]?.name}
                    </span>
                  ))}
                  <span className="text-xs text-slate-400 ml-auto flex-shrink-0">
                    {[responseDetails(item.type, item.content), new Date(item.createdAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                    })].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <div className="text-sm"><ResponseText type={item.type} content={item.content} /></div>
              </div>
            </div>
          )
        })}
      </div>

      {filtered.length > limit && (
        <button
          onClick={() => setLimit(current => current + PAGE_SIZE * 2)}
          className="w-full pt-3 text-sm font-medium text-brand-600 hover:text-brand-700"
        >
          View more ({(filtered.length - limit).toLocaleString()} more)
        </button>
      )}
      {filtered.length === 0 && (
        <p className="text-sm text-slate-400 py-4">No responses raise this theme.</p>
      )}
    </div>
  )
}
