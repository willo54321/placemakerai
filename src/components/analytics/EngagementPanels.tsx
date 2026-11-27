'use client'

import { useQuery } from '@tanstack/react-query'
import { STANCE_COLORS } from './PlotComparison'
import { Section, StatStrip, StanceLegend } from './report-ui'

// Participation metrics + audience segmentation, computed from live data by the
// programme endpoint. Rendered inside the analysis page's Participation view.

type TimelineWeek = { week: string; pins: number; forms: number; enquiries: number; registrations: number }
type Totals = { pins: number; survey: number; enquiries: number; registrations: number; stakeholders: number; contributions: number }
type AudienceSeg = { label: string; count: number; support: number; neutral: number; object: number }
type ProgrammeData = {
  participation: { totals: Totals; timeline: TimelineWeek[] }
  audience: { segments: AudienceSeg[]; organisations: number; stakeholdersByStance: Record<string, number>; stakeholderTotal: number }
}

// Channels in one restrained ramp (brand greens to slate), not a rainbow.
const CHANNEL = [
  { key: 'pins', label: 'Map comments', color: '#166534' },
  { key: 'forms', label: 'Survey', color: '#4ADE80' },
  { key: 'enquiries', label: 'Enquiries', color: '#64748B' },
  { key: 'registrations', label: 'Registrations', color: '#CBD5E1' },
] as const

export function EngagementPanels({ projectId }: { projectId: string }) {
  const { data } = useQuery<ProgrammeData>({
    queryKey: ['programme', projectId],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/programme`)
      if (!res.ok) throw new Error('Failed to load engagement data')
      return res.json()
    },
  })

  if (!data) return null
  const { participation, audience } = data
  const maxWeek = Math.max(1, ...participation.timeline.map(w => w.pins + w.forms + w.enquiries + w.registrations))

  const t = participation.totals
  const fmtWeek = (w?: string) => (w ? new Date(w).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')

  return (
    <div className="space-y-8">
      <Section title="Participation">
        <StatStrip
          stats={[
            { label: 'Contributions', value: t.contributions.toLocaleString() },
            { label: 'Map comments', value: t.pins.toLocaleString() },
            { label: 'Survey responses', value: t.survey.toLocaleString() },
            { label: 'Enquiries', value: t.enquiries.toLocaleString() },
            { label: 'Registered for updates', value: t.registrations.toLocaleString() },
          ]}
        />
      </Section>

      {participation.timeline.length > 1 && (
        <Section
          title="Contributions by week"
          action={
            <div className="flex flex-wrap gap-4">
              {CHANNEL.map(c => (
                <span key={c.key} className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.label}
                </span>
              ))}
            </div>
          }
        >
          <div className="rounded-xl border border-slate-200 bg-white px-5 pb-4 pt-5">
            <div className="flex h-40 items-stretch gap-2">
              {participation.timeline.map(w => {
                const total = w.pins + w.forms + w.enquiries + w.registrations
                return (
                  <div key={w.week} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                    <div className="flex w-full max-w-[36px] flex-col-reverse overflow-hidden rounded-t-sm" style={{ height: `${(total / maxWeek) * 100}%`, minHeight: total > 0 ? 3 : 0 }}>
                      {CHANNEL.map(c => {
                        const v = (w as Record<string, number | string>)[c.key] as number
                        return v > 0 ? <div key={c.key} style={{ height: `${(v / total) * 100}%`, background: c.color }} /> : null
                      })}
                    </div>
                    <div className="pointer-events-none absolute -top-7 z-10 hidden whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[11px] text-white group-hover:block">
                      Week of {fmtWeek(w.week)}: {total}
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="mt-2 flex justify-between border-t border-slate-100 pt-2 text-xs text-slate-400">
              <span>{fmtWeek(participation.timeline[0]?.week)}</span>
              <span>{fmtWeek(participation.timeline[participation.timeline.length - 1]?.week)}</span>
            </div>
          </div>
        </Section>
      )}

      {(audience.segments.length > 0 || audience.stakeholderTotal > 0 || audience.organisations > 0) && (
        <Section title="Who is taking part">
          {audience.segments.length === 0 ? (
            <StatStrip
              stats={[
                {
                  label: 'Organisations engaged',
                  value: audience.organisations + audience.stakeholderTotal,
                  detail: `${audience.organisations} via enquiries · ${audience.stakeholderTotal} in the register`,
                },
                ...Object.entries(audience.stakeholdersByStance)
                  .sort((a, b) => b[1] - a[1])
                  .map(([stance, n]) => ({ label: `${stance[0].toUpperCase()}${stance.slice(1)} stakeholders`, value: n })),
              ]}
            />
          ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {audience.segments.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
                <div className="space-y-3">
                  {audience.segments.map(seg => {
                    const max = Math.max(...audience.segments.map(x => x.count), 1)
                    return (
                      <div key={seg.label}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="text-slate-700">{seg.label}</span>
                          <span className="tabular-nums text-slate-500">{seg.count}</span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="flex h-full" style={{ width: `${(seg.count / max) * 100}%` }}>
                            {(['support', 'neutral', 'object'] as const).map(k => (
                              seg[k] > 0 ? <div key={k} style={{ width: `${(seg[k] / seg.count) * 100}%`, background: STANCE_COLORS[k] }} /> : null
                            ))}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="mt-4 border-t border-slate-100 pt-3"><StanceLegend /></div>
              </div>
            )}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="px-5 py-4">
                <div className="text-sm text-slate-500">Organisations engaged</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{audience.organisations + audience.stakeholderTotal}</div>
                <div className="mt-0.5 text-xs text-slate-400">{audience.organisations} via enquiries · {audience.stakeholderTotal} in the stakeholder register</div>
              </div>
              {audience.stakeholderTotal > 0 && (
                <div className="border-t border-slate-100 px-5 py-4">
                  <div className="mb-2 text-sm text-slate-500">Stakeholders by stance</div>
                  <div className="space-y-1.5">
                    {Object.entries(audience.stakeholdersByStance).sort((a, b) => b[1] - a[1]).map(([stance, n]) => (
                      <div key={stance} className="flex items-center justify-between text-sm">
                        <span className="capitalize text-slate-600">{stance}</span>
                        <span className="tabular-nums text-slate-900">{n}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          )}
        </Section>
      )}
    </div>
  )
}
