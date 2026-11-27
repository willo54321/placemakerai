'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchJson } from '@/lib/fetch-json'
import { toMapImageOverlays } from '@/components/useImageOverlays'
import { RefreshCw, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { Spinner } from '@/components/Spinner'
import { EstimatedProgress } from '@/components/EstimatedProgress'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import dynamic from 'next/dynamic'
import type { FeedbackMapPin } from '@/components/FeedbackMap'
import { CampaignDetection, CampaignAnalysis, ResponsesExplorer } from '@/components/analytics'
import { FeedbackBreakdown, StanceBar, STANCE_COLORS } from '@/components/analytics/PlotComparison'
import { ThemesTable } from '@/components/analytics/ThemesTable'
import { Section, StatStrip, StanceLegend, pct } from '@/components/analytics/report-ui'
import { EngagementPanels } from '@/components/analytics/EngagementPanels'

/**
 * Summary text with validated citation chips. The server replaces the model's
 * [#n] markers with [ref:<responseId>] tokens — every one checked against the
 * sample the model actually saw — and this renders each token as a numbered
 * chip that reveals the cited response in the explorer below.
 */
function CitedText({ text, onCite }: { text: string; onCite: (id: string) => void }) {
  const parts = text.split(/(\[ref:[^\]]+\])/g)
  let citation = 0
  return (
    <>
      {parts.map((part, index) => {
        const match = part.match(/^\[ref:([^\]]+)\]$/)
        if (!match) return <span key={index}>{part}</span>
        citation++
        return (
          <button
            key={index}
            onClick={() => onCite(match[1])}
            title="View the response this is drawn from"
            className="inline-flex items-center justify-center align-text-top w-[18px] h-[18px] rounded-full bg-brand-100 text-brand-700 hover:bg-brand-600 hover:text-white transition-colors text-[10px] font-semibold mx-0.5 tabular-nums"
          >
            {citation}
          </button>
        )
      })}
    </>
  )
}

const FeedbackMap = dynamic(
  () => import('@/components/FeedbackMap').then(mod => mod.FeedbackMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-96 bg-slate-100 animate-pulse flex items-center justify-center">
        <p className="text-slate-500 text-sm">Loading map…</p>
      </div>
    )
  }
)

interface AnalyticsTabProps {
  projectId: string
}

interface SentimentBreakdown {
  positive: number
  negative: number
  neutral: number
}

interface ThemeSentimentBreakdown {
  positive: number
  negative: number
  neutral: number
}

interface Theme {
  name: string
  count: number
  sentiment: 'positive' | 'negative' | 'neutral' | 'mixed'
  keywords: string[]
  sampleQuotes: string[]
  sentimentBreakdown?: ThemeSentimentBreakdown
}

interface HeadlineStat {
  text: string
  type: 'concern' | 'support' | 'neutral' | 'insight'
}

interface MaterialCategory {
  name: string
  count: number
  examples: string[]
}

interface MaterialAnalysis {
  summary: {
    material: number
    nonMaterial: number
    mixed: number
  }
  categories: {
    material: MaterialCategory[]
    nonMaterial: MaterialCategory[]
  }
}

interface AnalysisData {
  sentiment: {
    overall: 'positive' | 'negative' | 'neutral' | 'mixed'
    score: number
    breakdown: SentimentBreakdown
    bySource: {
      pins: SentimentBreakdown
      forms: SentimentBreakdown
      enquiries: SentimentBreakdown
    }
  }
  themes: {
    themes: Theme[]
    totalFeedback: number
  }
  summary: {
    executive: string
    keyFindings: string[]
    recommendations: string[]
    concernAreas: string[]
    supportAreas: string[]
  }
  headlineStats?: {
    stats: HeadlineStat[]
  }
  materialAnalysis?: MaterialAnalysis
  campaignAnalysis?: CampaignAnalysis
  geographic?: {
    clusters: Array<{
      latitude: number
      longitude: number
      sentiment: 'positive' | 'negative' | 'neutral' | 'mixed'
      count: number
    }>
  }
  analyzedAt: string
  feedbackCount: number
}

// Custom tooltip component for brand consistency
const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }> }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white shadow-lg rounded-lg border border-slate-200 p-3">
        {payload.map((entry, index) => (
          <div key={index} className="flex items-center gap-2 text-sm">
            <span className="w-3 h-3 rounded-full" style={{ backgroundColor: entry.color }} />
            <span className="text-slate-600">{entry.name}:</span>
            <span className="font-semibold text-slate-900">{entry.value}</span>
          </div>
        ))}
      </div>
    )
  }
  return null
}

/**
 * A live m:ss counter from a start time, ticking once a second. Shows how long
 * the run has actually been going — the Batch API doesn't report partial
 * progress, so elapsed time is the honest measure while it cooks.
 */
function ElapsedCounter({ since }: { since: string | number }) {
  const start = useMemo(() => new Date(since).getTime(), [since])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const secs = Math.max(0, Math.round((now - start) / 1000))
  return <>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</>
}

const ANALYTICS_VIEWS = [
  { id: 'summary', label: 'Summary' },
  { id: 'themes', label: 'Themes' },
  { id: 'map', label: 'Map' },
  { id: 'participation', label: 'Participation' },
  { id: 'responses', label: 'Responses' },
] as const
type AnalyticsView = typeof ANALYTICS_VIEWS[number]['id']

export function AnalyticsTab({ projectId }: AnalyticsTabProps) {
  const queryClient = useQueryClient()
  // Same query (and cache) as the project page: its image overlays give the heatmap context.
  const { data: projectData } = useQuery<{ imageOverlays?: Parameters<typeof toMapImageOverlays>[0]; publicPins?: Array<FeedbackMapPin & { mode?: string }> }>({
    queryKey: ['project', projectId],
    queryFn: () => fetchJson(`/api/projects/${projectId}`),
  })
  const mapOverlays = useMemo(() => toMapImageOverlays(projectData?.imageOverlays), [projectData?.imageOverlays])
  // The published map comments — the ones the analysis covers (issue reports are never shown).
  const mapPins = useMemo(
    () => (projectData?.publicPins ?? []).filter(pin => pin.mode !== 'issues' && pin.approved),
    [projectData?.publicPins]
  )
  // Newest feedback-kind Word template (if any) powers the Export Word button
  const { data: reportTemplates } = useQuery<Array<{ id: string; kind: string }>>({
    queryKey: ['report-templates', projectId],
    queryFn: () => fetchJson(`/api/projects/${projectId}/report-templates`),
  })
  const wordTemplate = (reportTemplates || []).find(t => t.kind === 'feedback')
  const [selectedTheme, setSelectedTheme] = useState<Theme | null>(null)
  const [focusResponse, setFocusResponse] = useState<{ id: string; nonce: number } | null>(null)
  const [view, setView] = useState<AnalyticsView>('summary')

  // Statement of Community Involvement: an editable Word document built from
  // the project's records with AI-drafted narrative (about 30 seconds).
  const generateSci = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/sci`, { method: 'POST' })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'The statement could not be generated')
      const name = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('Content-Disposition') ?? '')?.[1]
      return { blob: await res.blob(), name: name ? decodeURIComponent(name) : 'Statement of Community Involvement.docx' }
    },
    onSuccess: ({ blob, name }) => {
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = name
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      toast.success('Statement of Community Involvement downloaded')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const handleCite = (id: string) => {
    setFocusResponse(current => ({ id, nonce: (current?.nonce ?? 0) + 1 }))
    setView('responses')
  }

  // Latch so the auto-run effect fires AT MOST ONCE per mount and never
  // re-fires after a failure (which would otherwise loop forever since
  // `analysis` stays null on error).
  const hasAutoRun = useRef(false)

  // Fetch existing analysis. fetchJson throws on non-2xx so genuine server
  // errors surface via the query's `error` state instead of silently resolving.
  // While a run is in flight the server reports `processing: true` and this
  // query polls until the batch completes (the GET also finalizes it).
  const { data, isLoading, error } = useQuery({
    queryKey: ['analytics', projectId],
    queryFn: () => fetchJson(`/api/projects/${projectId}/analytics`),
    refetchInterval: (query) =>
      (query.state.data as { processing?: boolean } | undefined)?.processing ? 5000 : false,
  })

  // Start a new analysis run. Pass `force: true` to bypass the server-side
  // cache check. The POST returns immediately; results arrive via polling.
  const runAnalysis = useMutation({
    mutationFn: ({ force }: { force?: boolean } = {}) =>
      fetchJson(`/api/projects/${projectId}/analytics`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: force ?? false }),
      }),
    onSuccess: (result: { processing?: boolean; cached?: boolean }) => {
      queryClient.invalidateQueries({ queryKey: ['analytics', projectId] })
      if (result?.processing) {
        toast.success('Analysis started — results in a few minutes')
      } else {
        toast.success('Analysis complete!')
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to run analysis')
    },
  })

  const analysis: AnalysisData | null = data?.analysis
  const needsUpdate = data?.needsUpdate
  const feedbackCount = data?.feedbackCount || 0
  const processing = Boolean(data?.processing)
  const analysisFailed = Boolean(data?.analysisFailed)
  const finalizing = Boolean(data?.finalizing)
  // When the in-flight run began, for the elapsed counter: the server's stored
  // start time survives reloads; before the first poll lands, fall back to when
  // this tab fired the run.
  const runSince =
    (data?.startedAt as string | undefined) ??
    (runAnalysis.isPending && runAnalysis.submittedAt ? runAnalysis.submittedAt : undefined)
  const sentimentOverTime = data?.sentimentOverTime as
    | Array<{ week: string; support: number; neutral: number; object: number }>
    | undefined
  const newResponses = (data?.newResponses as number | undefined) ?? 0

  // Toast once when a polled run lands.
  const wasProcessing = useRef(false)
  useEffect(() => {
    if (wasProcessing.current && !processing && analysis) {
      toast.success('Analysis complete!')
    }
    wasProcessing.current = processing
  }, [processing, analysis])

  // Auto-run analysis at most once when needed and there's feedback. The latch
  // and the `isError` bail prevent the infinite-retry loop on POST failure.
  // Deps are scalar values only (no mutation-object identity) so the effect
  // doesn't re-fire on every render.
  const canAutoRun = Boolean(needsUpdate) && feedbackCount > 0 && !analysis && !processing && !analysisFailed
  useEffect(() => {
    if (
      canAutoRun &&
      !hasAutoRun.current &&
      !runAnalysis.isPending &&
      !runAnalysis.isError
    ) {
      hasAutoRun.current = true
      runAnalysis.mutate({})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAutoRun])

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-slate-500">Loading analysis…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="card p-8 text-center max-w-md mx-auto">
        <h3 className="font-semibold text-slate-900 mb-1">Couldn’t load the analysis</h3>
        <p className="text-slate-500 text-sm">Please try again later.</p>
      </div>
    )
  }

  if (feedbackCount === 0) {
    return (
      <div className="card p-10 text-center max-w-lg mx-auto">
        <h3 className="text-lg font-semibold text-slate-900 mb-2">No responses to analyse yet</h3>
        <p className="text-slate-500 leading-relaxed">
          Once map comments, survey responses or enquiries arrive, the analysis appears here.
        </p>
      </div>
    )
  }

  if (!analysis && processing) {
    return (
      <div className="card p-10 text-center max-w-lg mx-auto">
        <Spinner size="lg" />
        <h3 className="text-lg font-semibold text-slate-900 mt-5 mb-2">Analysing {feedbackCount} responses</h3>
        <p className="text-slate-500 leading-relaxed">
          Every response is classified for stance, themes, material planning considerations and campaigns. This usually takes a few minutes; you can leave this page and come back.
        </p>
        <p className="mt-5 text-sm text-slate-500 tabular-nums">
          {finalizing ? 'Collecting results' : 'Classifying'} · {runSince ? <ElapsedCounter since={runSince} /> : '0:00'} elapsed
        </p>
      </div>
    )
  }

  if (!analysis) {
    return (
      <div className="card p-10 text-center max-w-lg mx-auto">
        <h3 className="text-lg font-semibold text-slate-900 mb-2">Analyse your responses</h3>
        {analysisFailed && (
          <p className="text-sm text-red-700 bg-red-50 rounded-lg px-4 py-2 mb-4">
            The last analysis didn’t complete. Please run it again.
          </p>
        )}
        <p className="text-slate-500 mb-6 leading-relaxed">
          Classify all {feedbackCount} responses by stance and theme, and get a written summary with references to the responses behind it.
        </p>
        <button
          onClick={() => runAnalysis.mutate({})}
          disabled={runAnalysis.isPending}
          data-tour="run-analysis"
          className="btn-primary px-6 py-2.5"
        >
          {runAnalysis.isPending ? (
            <>
              <Spinner size="sm" />
              <span className="tabular-nums">Analysing… {runSince ? <ElapsedCounter since={runSince} /> : '0:00'}</span>
            </>
          ) : (
            'Run analysis'
          )}
        </button>
      </div>
    )
  }

  const b = analysis.sentiment.breakdown
  const total = b.positive + b.negative + b.neutral
  const src = analysis.sentiment.bySource
  const srcTotal = (x?: SentimentBreakdown) => (x ? x.positive + x.negative + x.neutral : 0)
  const channels = [
    [srcTotal(src.pins), 'map'],
    [srcTotal(src.forms), 'survey'],
    [srcTotal(src.enquiries), src.enquiries && srcTotal(src.enquiries) === 1 ? 'enquiry' : 'enquiries'],
  ].filter(([n]) => (n as number) > 0).map(([n, l]) => `${n} ${l}`).join(' · ')
  const analysedOn = new Date(analysis.analyzedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const coverage = (analysis as { coverage?: { total: number; analyzed: number; complete: boolean } }).coverage
  const material = analysis.materialAnalysis
  const materialThemes = new Set(material?.categories.material.map(c => c.name) ?? [])
  const nonMaterialThemes = new Set(material?.categories.nonMaterial.map(c => c.name) ?? [])
  const spatial = (analysis as { spatialInsights?: Array<{ areaLabel: string; theme: string; headline: string; count: number; areaTotal: number }> }).spatialInsights ?? []

  const showView = (v: AnalyticsView) => {
    setView(v)
    if (v !== 'responses') setSelectedTheme(null)
  }

  return (
    <div className="space-y-8 max-w-6xl">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-slate-900">Analysis</h2>
          <p className="text-slate-500 mt-1 text-sm tabular-nums">
            {analysis.feedbackCount} responses · updated {analysedOn}
            {!processing && !analysisFailed && needsUpdate && (
              <span className="text-amber-700">
                {' · '}
                {newResponses > 0
                  ? `${newResponses} new response${newResponses === 1 ? '' : 's'} since then`
                  : 'feedback has changed since then'}
              </span>
            )}
            {processing && (
              <span className="text-brand-700">
                {' · '}re-analysing{runSince && <> (<ElapsedCounter since={runSince} />)</>}, showing previous results
              </span>
            )}
            {!processing && analysisFailed && <span className="text-red-700"> · the last run failed, please try again</span>}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={() => generateSci.mutate()}
            disabled={generateSci.isPending}
            className="btn-secondary"
            title="Download a draft Statement of Community Involvement as an editable Word document"
          >
            <FileText size={15} /> Generate SCI
          </button>
          {wordTemplate && (
            <a
              href={`/api/projects/${projectId}/report-templates/${wordTemplate.id}/render`}
              className="btn-secondary"
              title="Download this analysis as a branded Word report"
            >
              Export Word
            </a>
          )}
          <button
            onClick={() => runAnalysis.mutate({ force: true })}
            disabled={runAnalysis.isPending || processing}
            title={
              processing
                ? 'A run is already in progress — results arrive when the batch completes'
                : runAnalysis.isPending
                  ? 'Starting the analysis run…'
                  : `Re-classify all ${feedbackCount} responses from scratch`
            }
            data-tour="run-analysis"
            className="btn-secondary"
          >
            {runAnalysis.isPending || processing ? (
              <>
                <Spinner size="sm" />
                Analysing…
              </>
            ) : (
              <>
                <RefreshCw size={15} />
                Re-analyse
              </>
            )}
          </button>
        </div>
      </div>

      {generateSci.isPending && (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <EstimatedProgress
            label="Writing the Statement of Community Involvement"
            expectedSeconds={Math.min(90, 22 + analysis.feedbackCount * 0.05)}
          />
        </div>
      )}

      {/* Section menu */}
      <div className="border-b border-slate-200">
        <nav className="flex gap-1 overflow-x-auto" aria-label="Analysis sections">
          {ANALYTICS_VIEWS.map(v => (
            <button
              key={v.id}
              onClick={() => showView(v.id)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                view === v.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {v.label}
            </button>
          ))}
        </nav>
      </div>

      {view === 'summary' && (
        <div className="space-y-8">
          <StatStrip
            stats={[
              { label: 'Responses', value: analysis.feedbackCount, detail: channels },
              { label: 'Support', value: `${pct(b.positive, total)}%`, detail: `${b.positive} responses`, color: STANCE_COLORS.support },
              { label: 'Neutral', value: `${pct(b.neutral, total)}%`, detail: `${b.neutral} responses`, color: STANCE_COLORS.neutral },
              { label: 'Object', value: `${pct(b.negative, total)}%`, detail: `${b.negative} responses`, color: STANCE_COLORS.object },
            ]}
            footer={<StanceBar support={b.positive} neutral={b.neutral} object={b.negative} />}
          />

          <div className="card p-6 lg:p-8">
            <h3 className="text-base font-semibold text-slate-900">Summary</h3>
            <p className="mt-3 max-w-4xl text-[15px] leading-7 text-slate-700">
              <CitedText text={analysis.summary.executive} onCite={handleCite} />
            </p>

            <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
              {analysis.summary.keyFindings.length > 0 && (
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Key findings</h4>
                  <ol className="mt-3 space-y-3">
                    {analysis.summary.keyFindings.map((finding, i) => (
                      <li key={i} className="flex gap-3 text-sm leading-6 text-slate-700">
                        <span className="w-4 flex-shrink-0 text-right font-medium tabular-nums text-slate-400">{i + 1}</span>
                        <span><CitedText text={finding} onCite={handleCite} /></span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {analysis.summary.recommendations.length > 0 && (
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Suggested next steps</h4>
                  <ol className="mt-3 space-y-3">
                    {analysis.summary.recommendations.map((rec, i) => (
                      <li key={i} className="flex gap-3 text-sm leading-6 text-slate-700">
                        <span className="w-4 flex-shrink-0 text-right font-medium tabular-nums text-slate-400">{i + 1}</span>
                        <span><CitedText text={rec} onCite={handleCite} /></span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            <p className="mt-8 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-400">
              Written by AI from {coverage && !coverage.complete ? `${coverage.analyzed} of ${coverage.total}` : analysis.feedbackCount} responses on {analysedOn}.
              Numbered references open the response a point draws on. Review before publishing.
            </p>
          </div>

          {(analysis.summary.concernAreas.length > 0 || analysis.summary.supportAreas.length > 0) && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {[
                { title: 'Main concerns', items: analysis.summary.concernAreas, color: STANCE_COLORS.object },
                { title: 'Most supported', items: analysis.summary.supportAreas, color: STANCE_COLORS.support },
              ].filter(c => c.items.length > 0).map(c => (
                <div key={c.title} className="rounded-xl border border-slate-200 bg-white p-5">
                  <h4 className="text-sm font-semibold text-slate-900">{c.title}</h4>
                  <ul className="mt-3 space-y-2">
                    {c.items.map((item, i) => (
                      <li key={i} className="flex gap-3 text-sm leading-6 text-slate-700">
                        <span className="mt-2.5 h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                        <span><CitedText text={item} onCite={handleCite} /></span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <FeedbackBreakdown projectId={projectId} />

          {sentimentOverTime && sentimentOverTime.length >= 2 && (
            <Section title="Stance by week" action={<StanceLegend />}>
              <div className="rounded-xl border border-slate-200 bg-white px-3 pb-3 pt-5">
                <div style={{ height: 200 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sentimentOverTime} margin={{ top: 0, right: 8, left: 0, bottom: 0 }} barCategoryGap="28%">
                      <XAxis
                        dataKey="week"
                        tickFormatter={(week: string) => new Date(week).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        axisLine={{ stroke: '#e2e8f0' }}
                        tickLine={false}
                        tick={{ fill: '#94a3b8', fontSize: 11 }}
                      />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11 }} width={32} allowDecimals={false} />
                      <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f8fafc' }} />
                      <Bar dataKey="support" name="Support" stackId="stance" fill={STANCE_COLORS.support} />
                      <Bar dataKey="neutral" name="Neutral" stackId="stance" fill={STANCE_COLORS.neutral} />
                      <Bar dataKey="object" name="Object" stackId="stance" fill={STANCE_COLORS.object} radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </Section>
          )}

          {analysis.campaignAnalysis && analysis.campaignAnalysis.campaigns.length > 0 && (
            <div className="card p-6" data-tour="campaign-detection">
              <CampaignDetection analysis={analysis.campaignAnalysis} />
            </div>
          )}
        </div>
      )}

      {view === 'themes' && (
        <div className="space-y-8">
          <Section
            title="Themes"
            action={<span className="text-xs text-slate-500">{analysis.themes.themes.length} themes across {analysis.themes.totalFeedback} responses. A response can raise several.</span>}
          >
            <ThemesTable
              projectId={projectId}
              themes={analysis.themes.themes}
              totalFeedback={analysis.themes.totalFeedback}
              materialThemes={materialThemes}
              nonMaterialThemes={nonMaterialThemes}
              onShowAll={name => {
                setSelectedTheme(analysis.themes.themes.find(t => t.name === name) ?? null)
                setView('responses')
              }}
            />
          </Section>

          {material && (
            <Section title="Material planning considerations">
              <StatStrip
                stats={[
                  { label: 'Material', value: material.summary.material, detail: `${pct(material.summary.material, analysis.feedbackCount)}% of responses` },
                  { label: 'Not material', value: material.summary.nonMaterial, detail: `${pct(material.summary.nonMaterial, analysis.feedbackCount)}% of responses` },
                  { label: 'Both', value: material.summary.mixed, detail: `${pct(material.summary.mixed, analysis.feedbackCount)}% of responses` },
                ]}
                footer={
                  <p className="text-xs leading-5 text-slate-500">
                    {material.categories.nonMaterial.length > 0
                      ? <>Not material: {material.categories.nonMaterial.map(c => `${c.name.toLowerCase()} (${c.count})`).join(', ')}. </>
                      : 'No responses raise only non-material matters. '}
                    Material considerations are those a planning authority can weigh in deciding the application; matters such as property values or private disputes are not.
                  </p>
                }
              />
            </Section>
          )}
        </div>
      )}

      {view === 'map' && (
        <div className="space-y-8">
          {mapPins.length > 0 ? (
            <Section
              title="Map comments"
              action={
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                  {/* Swatches match the map's pin colours */}
                  {([['#10B981', 'Positive'], ['#EF4444', 'Concern'], ['#F59E0B', 'Question'], ['#6366F1', 'Comment']] as const).map(([color, label]) => (
                    <span key={label} className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />
                      {label}
                    </span>
                  ))}
                </div>
              }
            >
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <FeedbackMap pins={mapPins} overlays={mapOverlays} height="480px" onSelect={handleCite} />
                {spatial.length > 0 && (
                  <ul className="divide-y divide-slate-100 border-t border-slate-200">
                    {spatial.map((s, i) => (
                      <li key={i} className="grid gap-1 px-5 py-4 md:grid-cols-[260px_1fr] md:gap-6">
                        <div>
                          <div className="text-sm font-medium text-slate-900">{s.areaLabel}</div>
                          <div className="mt-0.5 text-xs text-slate-500">{s.theme}</div>
                          <div className="text-xs tabular-nums text-slate-400">{s.count} of {s.areaTotal} responses in this area</div>
                        </div>
                        <p className="text-sm leading-6 text-slate-700">{s.headline}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Section>
          ) : (
            <div className="card p-8 text-center text-sm text-slate-500">No published map comments yet.</div>
          )}
        </div>
      )}

      {view === 'participation' && <EngagementPanels projectId={projectId} />}

      {view === 'responses' && (
        <ResponsesExplorer
          projectId={projectId}
          focusTheme={selectedTheme?.name ?? null}
          focusResponse={focusResponse}
        />
      )}
    </div>
  )
}
