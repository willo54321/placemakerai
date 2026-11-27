'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, type MotionValue } from 'framer-motion'
import { Mail, FileDown, Copy, RefreshCw, X, Check, MapPin } from 'lucide-react'
import DemoFrame from './DemoFrame'

/**
 * "Brief me" on a stakeholder record (src/app/projects/[id]/StakeholderBrief.tsx),
 * rebuilt as live DOM: the button is pressed, the log is read, and the meeting
 * brief fills in — what they've raised, what was promised and whether it
 * happened, what's still open — each point carrying the dates of the log
 * entries it comes from, then the branded PDF downloads.
 */

const fs = (min: number, vw: number, max: number) => `clamp(${min}px, ${vw}vw, ${max}px)`

const RAISED = [
  { t: 'Urgent meeting with the team and the principal contractor', d: ['20 Oct'] },
  { t: 'HGVs on Milton Road during the school run', d: ['20 Oct'] },
  { t: 'Advance notice before piling starts', d: ['22 Aug'] },
]
const PROMISED: Array<{ s: 'Done' | 'Outstanding'; t: string; d: string[] }> = [
  { s: 'Done', t: 'Notice of the start date and HGV route', d: ['22 Aug', '24 Jan'] },
  { s: 'Outstanding', t: 'Joint site walk, agreed on the 20 Oct call', d: ['20 Oct'] },
  { s: 'Outstanding', t: 'Weekly written update for residents', d: ['21 Oct'] },
]
const OPEN = [{ t: 'Their 20 Oct meeting request has had no reply for 37 days', d: ['20 Oct'] }]
// Reveal times (0–1 of the demo's progress): headings and items in reading order.
const STEP = 0.045
const AT = (() => {
  let t = 0.38
  const next = () => (t += STEP) - STEP
  return {
    raisedHead: next(), raised: RAISED.map(next),
    promisedHead: next(), promised: PROMISED.map(next),
    openHead: next(), open: OPEN.map(next),
  }
})()

const STATUS = { Done: { c: '#15803D', bg: '#F0FDF4' }, Outstanding: { c: '#B45309', bg: '#FFFBEB' } }

function Chips({ d }: { d: string[] }) {
  return (
    <span style={{ display: 'inline-flex', gap: 3, marginLeft: 5, verticalAlign: 'baseline' }}>
      {d.map(x => (
        <span key={x} style={{ fontSize: fs(6, 0.7, 8.5), fontWeight: 600, color: '#64748b', background: '#f1f5f9', borderRadius: 4, padding: '0 4px' }}>{x}</span>
      ))}
    </span>
  )
}

function Item({ p, at, reduced, children }: { p: MotionValue<number>; at: number; reduced: boolean; children: React.ReactNode }) {
  const opacity = useTransform(p, [at, at + 0.06], [0, 1])
  const y = useTransform(p, [at, at + 0.07], [8, 0])
  return <motion.div style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginTop: fs(3, 0.45, 6), ...(reduced ? {} : { opacity, y }) }}>{children}</motion.div>
}

function Heading({ p, at, reduced, children }: { p: MotionValue<number>; at: number; reduced: boolean; children: React.ReactNode }) {
  const opacity = useTransform(p, [at, at + 0.05], [0, 1])
  return <motion.div style={{ fontSize: fs(7.5, 0.86, 10.5), fontWeight: 700, color: '#0B2818', marginTop: fs(7, 1, 12), ...(reduced ? {} : { opacity }) }}>{children}</motion.div>
}

const text = { fontSize: fs(7.5, 0.86, 10.5), color: '#334155', lineHeight: 1.4 } as const

export default function BriefMeDemo({ progress }: { progress?: MotionValue<number> } = {}) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.45'] })
  // Pass progress through a JS transform (native scroll timelines mis-map inside pinned stages).
  const p = useTransform(progress ?? scrollYProgress, v => v)

  const press = useTransform(p, [0.08, 0.11, 0.14], [1, 0.93, 1])
  const btnOut = useTransform(p, [0.14, 0.18], [1, 0])
  const panelIn = useTransform(p, [0.13, 0.19], [0, 1])
  const loading = useTransform(p, [0.13, 0.17, 0.27, 0.3], [0, 1, 1, 0])
  const overview = useTransform(p, [0.29, 0.36], [0, 1])
  const pdfScale = useTransform(p, [0.88, 0.92, 0.96], [1, 1.12, 1])
  const toast = useTransform(p, [0.92, 0.97], [0, 1])
  const toastY = useTransform(p, [0.92, 0.97], [-6, 0])


  return (
    <DemoFrame url="platform.placemakerai.io" aspect={progress ? "16 / 12" : "16 / 14.5"} progressRef={ref} still={!!progress}>
      <div style={{ position: 'absolute', inset: 0, background: '#fff', padding: fs(12, 2, 22), display: 'flex', flexDirection: 'column' }}>
        {/* record header — product markup */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, paddingBottom: fs(10, 1.6, 16), borderBottom: '1px solid #f1f5f4' }}>
          <span style={{ width: 36, height: 36, borderRadius: 999, background: '#FEE2E2', color: '#B91C1C', fontWeight: 700, fontSize: fs(11, 1.4, 15), display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>MD</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={{ fontSize: fs(11, 1.35, 15.5), fontWeight: 700, color: '#0B2818', whiteSpace: 'nowrap' }}>Cllr Margaret Doyle</span>
              <span style={{ fontSize: fs(6.5, 0.8, 9.5), fontWeight: 700, color: '#B91C1C', background: '#FEE2E2', borderRadius: 999, padding: '1px 8px' }}>Opposed</span>
            </div>
            <div style={{ fontSize: fs(7.5, 0.9, 10.5), color: '#64748b', marginTop: 2, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Mail size={11} /> Ward councillor · Ashfield East
            </div>
          </div>
          <motion.span
            style={{ fontSize: fs(7.5, 0.92, 11), fontWeight: 600, color: '#0B2818', background: '#fff', border: '1px solid #d6dfda', borderRadius: 8, padding: '6px 12px', flex: 'none', ...(reduced ? { display: 'none' } : { scale: press, opacity: btnOut }) }}
          >
            Brief me
          </motion.span>
        </div>

        {/* the brief */}
        <motion.div style={{ marginTop: fs(10, 1.5, 14), flex: 1, minHeight: 0, border: '1px solid #e2e8f0', borderRadius: 10, display: 'flex', flexDirection: 'column', overflow: 'hidden', ...(reduced ? {} : { opacity: panelIn }) }}>
          <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 6, padding: `${fs(6, 0.8, 9)} ${fs(9, 1.2, 13)}`, borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: fs(8, 0.95, 11.5), fontWeight: 700, color: '#0B2818' }}>Meeting brief</div>
              <div style={{ fontSize: fs(6.5, 0.72, 9), color: '#94a3b8' }}>From 5 log entries</div>
            </div>
            <motion.span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: fs(7, 0.8, 10), fontWeight: 600, color: '#334155', borderRadius: 6, padding: '3px 6px', background: '#f8fafc', ...(reduced ? {} : { scale: pdfScale }) }}>
              <FileDown size={12} /> PDF
            </motion.span>
            <Copy size={12} color="#94a3b8" /><RefreshCw size={12} color="#94a3b8" /><X size={13} color="#94a3b8" />

            {/* download popover from the PDF button, with a thumbnail of the branded PDF */}
            <motion.div
              style={{ position: 'absolute', top: 'calc(100% + 4px)', right: fs(9, 1.2, 13), display: 'flex', alignItems: 'center', gap: 9, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 9, padding: `${fs(5, 0.7, 8)} ${fs(7, 0.9, 11)} ${fs(5, 0.7, 8)} ${fs(5, 0.7, 8)}`, boxShadow: '0 12px 28px -12px rgba(11,40,24,0.35)', ...(reduced ? { opacity: 0 } : { opacity: toast, y: toastY }) }}
            >
              <span style={{ width: fs(20, 2.2, 26), aspectRatio: '1 / 1.3', borderRadius: 3, border: '1px solid #e2e8f0', background: '#fff', overflow: 'hidden', flex: 'none', display: 'flex', flexDirection: 'column' }}>
                <span style={{ height: '30%', background: '#306339', display: 'flex', alignItems: 'center', paddingLeft: 2 }}>
                  <MapPin size={6} color="#4ADE80" strokeWidth={3} />
                </span>
                <span style={{ padding: '2px 2px 0', display: 'grid', gap: 1.5 }}>
                  {[90, 70, 80, 55].map(w => <span key={w} style={{ height: 1.5, width: `${w}%`, background: '#cbd5e1', borderRadius: 1 }} />)}
                </span>
              </span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: fs(7, 0.8, 10), fontWeight: 600, color: '#0B2818', whiteSpace: 'nowrap' }}>Meeting brief – Cllr Margaret Doyle.pdf</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: fs(6.5, 0.72, 9), color: '#15803D', marginTop: 1 }}>
                  <Check size={10} strokeWidth={3} /> Downloaded
                </span>
              </span>
            </motion.div>
          </div>

          <div style={{ position: 'relative', flex: 1, minHeight: 0, padding: `${fs(6, 0.9, 11)} ${fs(9, 1.2, 13)}`, overflow: 'hidden' }}>
            {!reduced && (
              <motion.div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, ...text, color: '#64748b', opacity: loading }}>
                <motion.span
                  style={{ width: 13, height: 13, borderRadius: 999, border: '2px solid #d1fae5', borderTopColor: '#16A34A', display: 'inline-block' }}
                  animate={{ rotate: 360 }}
                  transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
                />
                Reading 5 log entries…
              </motion.div>
            )}
            <motion.p style={{ ...text, margin: 0, color: '#0B2818', ...(reduced ? {} : { opacity: overview }) }}>
              Recorded as opposed and leading the residents’ campaign. Nothing logged since 21 October; their meeting request is still unanswered.
            </motion.p>

            <Heading p={p} at={AT.raisedHead} reduced={reduced}>What they’ve raised</Heading>
            {RAISED.map((r, i) => (
              <Item key={r.t} p={p} at={AT.raised[i]} reduced={reduced}>
                <span style={{ width: 4, height: 4, borderRadius: 999, background: '#94a3b8', marginTop: '0.55em', flex: 'none' }} />
                <span style={text}>{r.t}<Chips d={r.d} /></span>
              </Item>
            ))}

            <Heading p={p} at={AT.promisedHead} reduced={reduced}>What the team has promised</Heading>
            {PROMISED.map((c, i) => (
              <Item key={c.t} p={p} at={AT.promised[i]} reduced={reduced}>
                <span style={{ fontSize: fs(6, 0.68, 8.5), fontWeight: 700, color: STATUS[c.s].c, background: STATUS[c.s].bg, borderRadius: 4, padding: '1px 5px', flex: 'none', marginTop: 1 }}>{c.s}</span>
                <span style={text}>{c.t}<Chips d={c.d} /></span>
              </Item>
            ))}

            <Heading p={p} at={AT.openHead} reduced={reduced}>Still open</Heading>
            {OPEN.map((o, i) => (
              <Item key={o.t} p={p} at={AT.open[i]} reduced={reduced}>
                <span style={{ width: 4, height: 4, borderRadius: 999, background: '#F59E0B', marginTop: '0.55em', flex: 'none' }} />
                <span style={text}>{o.t}<Chips d={o.d} /></span>
              </Item>
            ))}
          </div>
        </motion.div>

      </div>
    </DemoFrame>
  )
}
