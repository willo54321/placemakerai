'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

export const STANCE_COLORS = { support: '#16A34A', neutral: '#94A3B8', object: '#DC2626' }

export function StanceBar({ support, neutral, object }: { support: number; neutral: number; object: number }) {
  const total = support + neutral + object || 1
  const seg = (n: number, c: string) => (n > 0 ? <div style={{ width: `${(n / total) * 100}%`, background: c }} className="h-full" /> : null)
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
      {seg(support, STANCE_COLORS.support)}
      {seg(neutral, STANCE_COLORS.neutral)}
      {seg(object, STANCE_COLORS.object)}
    </div>
  )
}

export type Segment = {
  key: string
  label: string
  color: string
  total: number
  support: number
  neutral: number
  object: number
  sublabel?: string
  theme?: string | null
  headline?: string | null
}

export type Breakdown = { key: string; label: string; segments: Segment[] }

function SegmentTable({ segments }: { segments: Segment[] }) {
  const max = Math.max(1, ...segments.map(s => s.total))
  const hasTheme = segments.some(s => s.theme)
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/60 text-left text-xs font-medium text-slate-500">
            <th className="py-2.5 pl-5 pr-3 text-xs font-medium text-slate-500">Segment</th>
            <th className="w-24 px-3 py-2.5 text-right text-xs font-medium text-slate-500">Responses</th>
            <th className="hidden px-3 py-2.5 text-xs font-medium text-slate-500 md:[display:table-cell]">Support · neutral · object</th>
            {hasTheme && <th className="hidden w-[34%] py-2.5 pl-3 pr-5 text-xs font-medium text-slate-500 lg:[display:table-cell]">Leading theme</th>}
          </tr>
        </thead>
        <tbody>
          {segments.map(s => (
            <tr key={s.key} className="border-b border-slate-100 last:border-0 align-top">
              <td className="py-3 pl-5 pr-3">
                <div className="font-medium text-slate-900">{s.label}</div>
                {s.sublabel && <div className="mt-0.5 text-xs text-slate-400">{s.sublabel}</div>}
              </td>
              <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">{s.total}</td>
              <td className="hidden px-3 py-3 md:[display:table-cell]">
                <div style={{ width: `${Math.max(18, (s.total / max) * 100)}%` }}>
                  <StanceBar support={s.support} neutral={s.neutral} object={s.object} />
                </div>
                <div className="mt-1 text-xs tabular-nums text-slate-500">{s.support} · {s.neutral} · {s.object}</div>
              </td>
              {hasTheme && <td className="hidden py-3 pl-3 pr-5 lg:[display:table-cell]">
                {s.theme ? (
                  <>
                    <div className="text-slate-700">{s.theme}</div>
                    {s.headline && <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500">{s.headline}</p>}
                  </>
                ) : <span className="text-slate-400">—</span>}
              </td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Breakdown of all feedback, sliced by a chosen dimension (zone or source).
// Dimensions with fewer than two segments are hidden.
export function FeedbackBreakdown({ projectId }: { projectId: string }) {
  const { data } = useQuery<{ breakdowns: Breakdown[] }>({
    queryKey: ['programme', projectId],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/programme`)
      if (!res.ok) throw new Error('Failed to load breakdown data')
      return res.json()
    },
  })

  const breakdowns = (data?.breakdowns ?? []).filter(b => b.segments.length >= 2)
  const [dim, setDim] = useState<string | null>(null)
  if (breakdowns.length === 0) return null
  const active = breakdowns.find(b => b.key === dim) ?? breakdowns[0]

  return (
    <div>
      <div className="flex items-end justify-between flex-wrap gap-3 mb-3">
        <h3 className="text-base font-semibold text-slate-900">Breakdown</h3>
        {breakdowns.length > 1 && (
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {breakdowns.map(b => (
              <button
                key={b.key}
                onClick={() => setDim(b.key)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  active.key === b.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <SegmentTable segments={active.segments} />
    </div>
  )
}
