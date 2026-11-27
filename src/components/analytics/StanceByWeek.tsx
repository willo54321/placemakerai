'use client'

/*
 * Stance by week: one full-height column per week, split bottom-up into
 * objection, neutral and support as shares of every response that week, so
 * both extremes sit on a baseline. Every week has the same width; the number
 * of responses is printed under each column and weeks with fewer than 5 are
 * faded, so a thin week can't pass for a busy one. Weeks with no responses
 * keep a hatched slot. Events from the engagement log are pinned to their
 * weekday inside their week's column and listed below.
 */

import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'

export type StanceWeek = { week: string; support: number; neutral: number; object: number }
export type Milestone = { date: string; label: string; kind: 'event' | 'letter' | 'campaign' }

const SUPPORT = '#16A34A'
const OBJECT = '#B91C1C'
const NEUTRAL = '#94A3B8'
const SLATE_900 = '#0F172A'
const SLATE_600 = '#475569'
const SLATE_500 = '#64748B'
const SLATE_400 = '#94A3B8'
const SLATE_300 = '#CBD5E1'
const SLATE_200 = '#E2E8F0'

const MAX_WEEKS = 16
const RAIL = 22 // event rail above the plot
const PLOT_H = 180
const BAND = 28 // label band below the plot
const AXIS_W = 34
const RIGHT_PAD = 2
const GAP = 3
const LOW_N = 5
const NARROW = 420

const KIND_LABEL: Record<Milestone['kind'], string> = { event: 'Event', letter: 'Letter drop', campaign: 'Update sent' }

const total = (w: StanceWeek) => w.support + w.neutral + w.object
const pct = (v: number, n: number) => (n > 0 ? Math.round((v / n) * 100) : 0)
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const weekOf = (iso: string) => {
  const d = new Date(iso)
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  m.setUTCDate(m.getUTCDate() - ((m.getUTCDay() + 6) % 7))
  return m.toISOString().slice(0, 10)
}
/** 0 = Monday … 6 = Sunday */
const weekday = (iso: string) => (new Date(iso).getUTCDay() + 6) % 7
const textW = (s: string) => s.length * 5.6 // ~10px DM Sans

/** Weeks shown: the latest MAX_WEEKS, starting from the first with any responses. */
function visibleWeeks(all: StanceWeek[]): StanceWeek[] {
  const recent = all.slice(-MAX_WEEKS)
  const first = recent.findIndex(w => total(w) > 0)
  return first < 0 ? [] : recent.slice(first)
}

/** One factual sentence about when people responded and how. Pure; never divides by zero. */
export function stanceByWeekHeadline(allWeeks: StanceWeek[]): string | null {
  const weeks = visibleWeeks(allWeeks)
  const N = weeks.reduce((a, w) => a + total(w), 0)
  if (N === 0) return null
  const live = weeks.filter(w => total(w) > 0)

  if (live.length === 1) {
    const w = live[0]
    if (N === 1) {
      const how = w.object ? 'it objected' : w.support ? 'it supported' : 'it was neutral'
      return `The one response came in the week of ${fmtDay(w.week)}; ${how}.`
    }
    return `All ${N} responses came in the week of ${fmtDay(w.week)}; ${w.object} of them objected and ${w.support} supported.`
  }

  // Busiest pair of consecutive weeks (first one wins a tie).
  let bi = 0
  let B = -1
  for (let i = 0; i < weeks.length - 1; i++) {
    const b = total(weeks[i]) + total(weeks[i + 1])
    if (b > B) { B = b; bi = i }
  }
  if (B * 2 >= N) {
    const pair = [weeks[bi], weeks[bi + 1]].filter(w => total(w) > 0)
    const o = pair.reduce((a, w) => a + w.object, 0)
    const s = pair.reduce((a, w) => a + w.support, 0)
    const when = pair.length === 2
      ? `the weeks of ${fmtDay(pair[0].week)} and ${fmtDay(pair[1].week)}`
      : `the week of ${fmtDay(pair[0].week)}`
    return `${B} of ${N} responses came in ${when}; ${o} of them objected and ${s} supported.`
  }

  const O = weeks.reduce((a, w) => a + w.object, 0)
  const solid = live.filter(w => total(w) >= LOW_N).map(w => pct(w.object, total(w)))
  const lo = Math.min(...solid)
  const hi = Math.max(...solid)
  const range = solid.length >= 2 && lo !== hi ? `, between ${lo}% and ${hi}% in weeks with ${LOW_N} or more responses` : ''
  return `Responses were spread over ${live.length} weeks; objection was ${O} of ${N} (${pct(O, N)}%)${range}.`
}

type Row = StanceWeek & { n: number; label: string; events: Milestone[]; marker: number | null }

function Tip({ r }: { r: Row }) {
  const rows: Array<[string, number, string]> = [['Support', r.support, SUPPORT], ['Neutral', r.neutral, NEUTRAL], ['Object', r.object, OBJECT]]
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs shadow-lg">
      <div className="mb-1.5 font-semibold text-slate-900">Week of {r.label}</div>
      {rows.map(([l, v, c]) => (
        <div key={l} className="flex items-center gap-2 tabular-nums text-slate-600">
          <span className="h-2 w-2 rounded-full" style={{ background: c }} />
          <span className="w-14">{l}</span>
          <span className="font-medium text-slate-900">{v}</span>
          {r.n > 0 && <span className="text-slate-400">· {pct(v, r.n)}%</span>}
        </div>
      ))}
      <div className="mt-1.5 border-t border-slate-100 pt-1.5 tabular-nums text-slate-500">
        {r.n} {r.n === 1 ? 'response' : 'responses'}
      </div>
      {r.events.map(e => (
        <div key={e.date + e.label} className="mt-1 max-w-[220px] text-slate-600">
          <span className="font-medium text-slate-900">{KIND_LABEL[e.kind]}:</span> {e.label}
        </div>
      ))}
    </div>
  )
}

type Label = { i: number; text: string; x: number; anchor: 'start' | 'middle' | 'end'; left: number; right: number; low: boolean }

/** Greedy de-collision: first and last are placed first, then the rest left to right. */
function placeLabels(cands: Label[], firstI: number, lastI: number): Label[] {
  const order = [...cands].sort((a, b) => {
    const rank = (l: Label) => (l.i === firstI ? 0 : l.i === lastI ? 1 : 2)
    return rank(a) - rank(b) || a.i - b.i
  })
  const placed: Label[] = []
  for (const l of order) {
    if (placed.some(p => l.left < p.right + 4 && l.right > p.left - 4)) continue
    placed.push(l)
  }
  return placed
}

export function StanceByWeek({ weeks: allWeeks, milestones }: { weeks: StanceWeek[]; milestones: Milestone[] }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  const weeks = visibleWeeks(allWeeks)
  const N = weeks.reduce((a, w) => a + total(w), 0)
  const hasData = N > 0

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasData])

  if (!hasData) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-500">
        No responses with a stance yet.
      </div>
    )
  }

  const hidden = allWeeks.slice(0, allWeeks.length - weeks.length).reduce((a, w) => a + total(w), 0)
  const byWeek = new Map<string, Milestone[]>()
  milestones.forEach(m => { const k = weekOf(m.date); byWeek.set(k, [...(byWeek.get(k) ?? []), m]) })
  let markerNo = 0
  const rows: Row[] = weeks.map(w => {
    const events = (byWeek.get(w.week) ?? []).slice().sort((a, b) => a.date.localeCompare(b.date))
    return { ...w, n: total(w), label: fmtDay(w.week), events, marker: events.length ? ++markerNo : null }
  })
  const markers = rows.filter(r => r.marker !== null)
  const anyLow = rows.some(r => r.n > 0 && r.n < LOW_N)
  const headline = stanceByWeekHeadline(allWeeks)

  const narrow = width > 0 && width < NARROW
  const plotW = Math.max(0, width - AXIS_W - RIGHT_PAD)
  const colW = Math.max(1, (plotW - GAP * (rows.length - 1)) / rows.length)
  const lay = { x: rows.map((_, i) => i * (colW + GAP)), w: rows.map(() => colW) }
  const X0 = AXIS_W
  const yTop = RAIL
  const yBot = RAIL + PLOT_H
  const H = RAIL + PLOT_H + BAND
  const firstI = 0
  const lastI = rows.length - 1

  // Event rail: one marker per week, at the (mean) weekday inside that week's column.
  const rail = markers.map(r => {
    const i = rows.indexOf(r)
    const xs = r.events.map(e => X0 + lay.x[i] + (lay.w[i] * (weekday(e.date) + 0.5)) / 7)
    const x = xs.reduce((a, b) => a + b, 0) / xs.length
    return { no: r.marker as number, x, cx: x }
  })
  for (let j = 1; j < rail.length; j++) rail[j].cx = Math.max(rail[j].cx, rail[j - 1].cx + 17)
  for (let j = rail.length - 1; j >= 0; j--) {
    const maxX = j === rail.length - 1 ? X0 + plotW - 8 : rail[j + 1].cx - 17
    rail[j].cx = Math.max(X0 + 8, Math.min(rail[j].cx, maxX))
  }

  // Label band candidates.
  const line1: Label[] = []
  const line2: Label[] = []
  rows.forEach((r, i) => {
    const x0 = X0 + lay.x[i]
    const cw = lay.w[i]
    const edge = i === firstI || i === lastI
    const mk = (text: string, low: boolean): Label => {
      const tw = textW(text)
      if (tw <= cw || (!edge)) return { i, text, x: x0 + cw / 2, anchor: 'middle', left: x0 + cw / 2 - tw / 2, right: x0 + cw / 2 + tw / 2, low }
      if (i === firstI) return { i, text, x: x0, anchor: 'start', left: x0, right: x0 + tw, low }
      return { i, text, x: x0 + cw, anchor: 'end', left: x0 + cw - tw, right: x0 + cw, low }
    }
    const low = r.n > 0 && r.n < LOW_N
    const t1 = r.n === 0 ? '0' : edge || cw >= 26 ? `n ${r.n}` : cw >= 12 ? String(r.n) : null
    if (t1 && (edge || textW(t1) <= cw + 2)) line1.push(mk(t1, low))
    if (edge || (!narrow && cw >= 34)) line2.push(mk(r.label, false))
  })
  const labels1 = placeLabels(line1, firstI, lastI)
  const labels2 = placeLabels(line2, firstI, lastI)

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - X0
    const i = lay.x.findIndex((x0, j) => x >= x0 - GAP / 2 && x < x0 + lay.w[j] + GAP / 2)
    setHover(i >= 0 ? i : null)
  }

  const hov = hover !== null && hover < rows.length ? hover : null
  let tipStyle: CSSProperties | undefined
  if (hov !== null) {
    const x0 = X0 + lay.x[hov]
    const x1 = x0 + lay.w[hov]
    const TIP_W = 210
    const left = (x0 + x1) / 2 < width / 2 ? x1 + 10 : x0 - 10 - TIP_W
    tipStyle = { left: Math.max(0, Math.min(left, width - TIP_W)), top: yTop + 8, width: TIP_W }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-5 pb-4 pt-5">
      {headline && <p className="text-sm font-medium text-slate-900">{headline}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        {([['Object', OBJECT], ['Neutral', NEUTRAL], ['Support', SUPPORT]] as const).map(([l, c]) => (
          <span key={l} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c }} /> {l}</span>
        ))}
        {markers.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-600 text-[9px] font-semibold text-white">1</span>
            Event, letter drop or update, listed below
          </span>
        )}
      </div>

      <div ref={ref} className="relative mt-3" style={{ height: H }}>
        {width > 0 && (
          <svg width={width} height={H} className="block touch-pan-y overflow-hidden" aria-hidden="true"
            onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
            <defs>
              <pattern id={`${uid}-hatch`} patternUnits="userSpaceOnUse" width={4} height={4} patternTransform="rotate(45)">
                <line x1={0} y1={0} x2={0} y2={4} stroke={SLATE_200} strokeWidth={1} />
              </pattern>
              {rows.map((_, i) => (
                <clipPath key={i} id={`${uid}-c${i}`}>
                  <rect x={X0 + lay.x[i]} y={yTop} width={Math.max(0, lay.w[i])} height={PLOT_H} rx={2} />
                </clipPath>
              ))}
            </defs>

            {/* y axis */}
            {[[0, yBot], [50, yTop + PLOT_H / 2], [100, yTop]].map(([v, y]) => (
              <g key={v}>
                <text x={X0 - 8} y={y} textAnchor="end" dominantBaseline="middle" fontSize={11} fill={SLATE_500}>{v}%</text>
                <line x1={X0 - 5} x2={X0 - 2} y1={y} y2={y} stroke={SLATE_300} strokeWidth={1} />
              </g>
            ))}

            {/* columns */}
            {rows.map((r, i) => {
              const x0 = X0 + lay.x[i]
              const cw = lay.w[i]
              const dim = hov !== null && hov !== i ? 0.6 : 1
              if (r.n === 0) {
                return <rect key={r.week} x={x0} y={yTop} width={cw} height={PLOT_H} rx={2} fill={`url(#${uid}-hatch)`} opacity={dim} />
              }
              const low = r.n < LOW_N
              const segs: Array<[number, string]> = [[r.object, OBJECT], [r.neutral, NEUTRAL], [r.support, SUPPORT]]
              const lastNonZero = segs.map(s => s[0] > 0).lastIndexOf(true)
              let y = yBot
              const parts: ReactNode[] = []
              const seps: number[] = []
              const texts: ReactNode[] = []
              segs.forEach(([v, c], j) => {
                if (v <= 0) return
                const h = (v / r.n) * PLOT_H
                y -= h
                parts.push(<rect key={j} x={x0} y={y} width={cw} height={h} fill={c} />)
                if (j < lastNonZero) seps.push(y)
                if (!narrow && !low && cw >= 28 && h >= 18) {
                  texts.push(
                    <text key={j} x={x0 + cw / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="middle"
                      fontSize={10} fontWeight={600} fill="#fff" className="tabular-nums">{pct(v, r.n)}%</text>,
                  )
                }
              })
              return (
                <g key={r.week} clipPath={`url(#${uid}-c${i})`} opacity={(low ? 0.45 : 1) * dim}>
                  {parts}
                  {seps.map(sy => <line key={sy} x1={x0} x2={x0 + cw} y1={sy} y2={sy} stroke="#fff" strokeWidth={1} />)}
                  {texts}
                </g>
              )
            })}

            {/* 50% reference, visible over any colour */}
            <line x1={X0} x2={X0 + plotW} y1={yTop + PLOT_H / 2} y2={yTop + PLOT_H / 2} stroke="#fff" strokeWidth={1} strokeDasharray="3 3" />

            {/* event rail */}
            {rail.map(m => (
              <g key={m.no}>
                <line x1={m.x} x2={m.x} y1={RAIL - 3} y2={yBot} stroke={SLATE_900} strokeOpacity={0.4} strokeWidth={1} strokeDasharray="2 3" />
                {Math.abs(m.cx - m.x) > 1 && <line x1={m.cx} x2={m.x} y1={11} y2={RAIL - 3} stroke={SLATE_400} strokeWidth={1} />}
                <circle cx={m.cx} cy={11} r={8} fill={SLATE_600} stroke="#fff" strokeWidth={2} />
                <text x={m.cx} y={11} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={600} fill="#fff">{m.no}</text>
              </g>
            ))}

            {/* hovered column outline */}
            {hov !== null && (
              <rect x={X0 + lay.x[hov] - 0.75} y={yTop - 0.75} width={lay.w[hov] + 1.5} height={PLOT_H + 1.5} rx={2.5}
                fill="none" stroke={SLATE_900} strokeWidth={1.5} pointerEvents="none" />
            )}

            {/* label band */}
            {labels1.map(l => (
              <text key={`n${l.i}`} x={l.x} y={yBot + 11} textAnchor={l.anchor} dominantBaseline="middle" fontSize={10}
                fill={l.low ? SLATE_400 : SLATE_500} fontStyle={l.low ? 'italic' : undefined} className="tabular-nums">{l.text}</text>
            ))}
            {labels2.map(l => (
              <text key={`d${l.i}`} x={l.x} y={yBot + 23} textAnchor={l.anchor} dominantBaseline="middle" fontSize={10} fill={SLATE_500}>{l.text}</text>
            ))}
          </svg>
        )}
        {hov !== null && tipStyle && (
          <div className="pointer-events-none absolute z-10" style={tipStyle}><Tip r={rows[hov]} /></div>
        )}
      </div>

      {anyLow && <p className="mt-1 text-[11px] text-slate-500">Faded columns have fewer than {LOW_N} responses.</p>}
      {hidden > 0 && (
        <p className="mt-1 text-xs text-slate-400">
          Showing from the week of {fmtDay(weeks[0].week)}. {hidden} earlier {hidden === 1 ? 'response is' : 'responses are'} not shown.
        </p>
      )}

      {markers.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
          {markers.flatMap(r => r.events.map(e => (
            <li key={e.date + e.label} className="flex items-baseline gap-2">
              <span className="flex h-4 w-4 flex-none items-center justify-center self-center rounded-full bg-slate-600 text-[10px] font-semibold text-white">{r.marker}</span>
              <span>
                <span className="tabular-nums text-slate-400">{fmtDay(e.date)}</span>
                {' · '}<span className="text-slate-700">{e.label}</span> <span className="text-slate-400">({lower(KIND_LABEL[e.kind])})</span>
              </span>
            </li>
          )))}
        </ul>
      )}

      <table className="sr-only">
        <caption>Responses by week, by stance</caption>
        <thead>
          <tr><th scope="col">Week of</th><th scope="col">Object</th><th scope="col">Neutral</th><th scope="col">Support</th><th scope="col">Responses</th><th scope="col">Events</th></tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.week}>
              <th scope="row">{r.label}</th>
              <td>{r.object}{r.n > 0 ? ` (${pct(r.object, r.n)}%)` : ''}</td>
              <td>{r.neutral}{r.n > 0 ? ` (${pct(r.neutral, r.n)}%)` : ''}</td>
              <td>{r.support}{r.n > 0 ? ` (${pct(r.support, r.n)}%)` : ''}</td>
              <td>{r.n}</td>
              <td>{r.events.map(e => `${KIND_LABEL[e.kind]}: ${e.label}`).join('; ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
