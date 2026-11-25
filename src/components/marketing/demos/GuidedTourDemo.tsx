'use client'

import { useRef, useState } from 'react'
import { AnimatePresence, motion, useScroll, useTransform, useReducedMotion, useMotionValueEvent, type MotionValue } from 'framer-motion'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import DemoFrame from './DemoFrame'
import MapBase from './MapBase'

/**
 * The guided tour player (src/app/embed/[id]/TourPlayer.tsx), rebuilt as live
 * DOM over the real satellite base. Scroll steps through the stops: the camera
 * flies between them, each stop's spotlight dims the map outside its area, and
 * the left panel swaps the story, progress bar and dots like the product.
 * Reduced-motion shows stop 2, still.
 */

// Stop areas in camera-local % — placed on the real imagery around MapBase's
// default centre at zoom 16 — and `at`, where each lands in the frame (clear of
// the panel). The camera layer overhangs the frame by BLEED% each side; every
// pan stays within that so the frame edge is never uncovered.
const STOPS = [
  {
    title: 'The Phase 2 site',
    text: 'Around 240 new homes on the fields east of the existing estate, with a 2.4-hectare village green, play space and a community orchard at its heart.',
    poly: '64,42 74,40 90,46 92,60 84,70 66,68',
    c: { x: 78, y: 55 },
    at: { x: 70, y: 52 },
  },
  {
    title: 'Orchard Close boundary',
    text: 'The nearest new homes sit behind a 15-metre planted buffer, and the mature oaks along the footpath are kept.',
    poly: '55,36 61,35 63,66 57,67',
    c: { x: 59, y: 51 },
    at: { x: 68, y: 50 },
    response: { text: 'Glad the oaks are staying. Will the buffer be planted before the houses go up?', date: '12 Nov 2026' },
  },
  {
    title: 'Station Road access',
    text: 'One new junction on Station Road serves the whole phase, with a signal-controlled crossing on the walk to the primary school.',
    poly: '68,80 82,76 84,86 70,90',
    c: { x: 76, y: 83 },
    at: { x: 70, y: 76 },
  },
]

// Scroll timeline: hold on each stop, fly between them.
const HOLD = [
  [0, 0.26],
  [0.38, 0.6],
  [0.72, 1],
] as const
const SWITCH = [0.32, 0.66]
// Pan only — scaling Google's tiles opens visible seams between them.
const BLEED = 25
const K = 1 + (2 * BLEED) / 100
// Camera-%-of-itself offset that brings camera-local point u to frame point t.
const pan = (u: number, t: number) => (t - 50 - K * (u - 50)) / K

const KEYS = [HOLD[0][0], HOLD[0][1], HOLD[1][0], HOLD[1][1], HOLD[2][0], HOLD[2][1]]
const along = (vals: number[]) => [vals[0], vals[0], vals[1], vals[1], vals[2], vals[2]]

// One stop's spotlight (map dimmed outside its area) and numbered marker,
// faded in while the camera holds on it.
function Spotlight({ p, i, reduced, active }: { p: MotionValue<number>; i: number; reduced: boolean; active: boolean }) {
  const [a, b] = HOLD[i]
  const op = useTransform(
    p,
    i === 0 ? [b, b + 0.04] : i === 2 ? [a - 0.04, a] : [a - 0.04, a, b, b + 0.04],
    i === 0 ? [1, 0] : i === 2 ? [0, 1] : [0, 1, 1, 0],
  )
  const sc = useTransform(op, [0, 1], [0.6, 1])
  const s = STOPS[i]
  return (
    <motion.div style={{ position: 'absolute', inset: 0, zIndex: 1, ...(reduced ? { opacity: active ? 1 : 0 } : { opacity: op }) }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden>
        <path d={`M0 0H100V100H0Z M${s.poly.replace(/ /g, ' L')}Z`} fillRule="evenodd" fill="rgba(6,22,12,0.5)" />
        <polygon points={s.poly} fill="rgba(22,163,74,0.12)" stroke="#16A34A" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <motion.span
        style={{
          position: 'absolute',
          left: `${s.c.x}%`,
          top: `${s.c.y}%`,
          translateX: '-50%',
          translateY: '-50%',
          width: 'clamp(18px, 2.1vw, 26px)',
          height: 'clamp(18px, 2.1vw, 26px)',
          borderRadius: 999,
          background: '#16A34A',
          color: '#fff',
          border: '2px solid #fff',
          boxShadow: '0 4px 12px -3px rgba(0,0,0,0.45)',
          fontSize: 'clamp(9px, 1.05vw, 12px)',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          ...(reduced ? {} : { scale: sc }),
        }}
      >
        {i + 1}
      </motion.span>
    </motion.div>
  )
}

export default function GuidedTourDemo() {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start 0.6', 'end 0.35'] })
  const [stop, setStop] = useState(reduced ? 1 : 0)
  useMotionValueEvent(p, 'change', v => {
    if (reduced) return
    setStop(v < SWITCH[0] ? 0 : v < SWITCH[1] ? 1 : 2)
  })
  const shown = reduced ? 1 : stop

  // Camera: pan between stops.
  const x = useTransform(p, KEYS, along(STOPS.map(s => pan(s.c.x, s.at.x))).map(v => `${v}%`))
  const y = useTransform(p, KEYS, along(STOPS.map(s => pan(s.c.y, s.at.y))).map(v => `${v}%`))
  const panelX = useTransform(p, [0, 0.1], [-18, 0])
  const panelO = useTransform(p, [0, 0.1], [0, 1])
  const s = STOPS[shown]

  return (
    <DemoFrame url="yourproject.co.uk" progressRef={ref} aspect="5 / 4">
      {/* camera */}
      <motion.div
        style={{
          position: 'absolute',
          inset: `-${BLEED}%`,
          willChange: 'transform',
          ...(reduced
            ? { transform: `translate(${pan(STOPS[1].c.x, STOPS[1].at.x)}%, ${pan(STOPS[1].c.y, STOPS[1].at.y)}%)` }
            : { x, y }),
        }}
      >
        <div style={{ position: 'absolute', inset: 0, isolation: 'isolate' }}>
          <MapBase zoom={16} />
        </div>
        {STOPS.map((_, i) => (
          <Spotlight key={i} p={p} i={i} reduced={reduced} active={i === shown} />
        ))}
      </motion.div>

      {/* tour panel — product markup */}
      <motion.div
        style={{
          position: 'absolute',
          top: '4%',
          bottom: '4%',
          left: '2.5%',
          width: '38%',
          minWidth: 180,
          maxWidth: 260,
          background: '#fff',
          borderRadius: 12,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 12px 34px -12px rgba(10,41,25,0.5)',
          ...(reduced ? {} : { x: panelX, opacity: panelO }),
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 'clamp(7px,1vw,11px) clamp(10px,1.4vw,14px)', borderBottom: '1px solid #f1f5f4' }}>
          <span style={{ fontSize: 'clamp(7.5px, 0.9vw, 10.5px)', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Walk the Phase 2 masterplan</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 'clamp(7px, 0.85vw, 10px)', color: '#64748b', flex: 'none' }}>
            <X size={10} /> Leave tour
          </span>
        </div>
        <div style={{ height: 3, background: '#f1f5f9' }}>
          <motion.div
            style={{ height: '100%', background: '#16A34A' }}
            initial={false}
            animate={{ width: `${((shown + 1) / STOPS.length) * 100}%` }}
            transition={{ duration: reduced ? 0 : 0.5, ease: [0.19, 1, 0.22, 1] }}
          />
        </div>

        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: 'clamp(10px,1.5vw,16px) clamp(10px,1.4vw,15px)' }}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={shown}
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 'clamp(16px,1.9vw,22px)', height: 'clamp(16px,1.9vw,22px)', borderRadius: 999, background: '#16A34A', color: '#fff', fontSize: 'clamp(8px,0.95vw,11px)', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{shown + 1}</span>
                <span style={{ fontSize: 'clamp(6.5px, 0.8vw, 9px)', color: '#94a3b8' }}>Stop {shown + 1} of {STOPS.length}</span>
              </div>
              <div style={{ marginTop: 'clamp(6px,0.9vw,10px)', fontSize: 'clamp(9.5px, 1.2vw, 14px)', fontWeight: 700, color: '#0B2818', lineHeight: 1.2 }}>{s.title}</div>
              <p style={{ margin: 'clamp(4px,0.6vw,7px) 0 0', fontSize: 'clamp(7.5px, 0.9vw, 10.5px)', lineHeight: 1.5, color: '#475569' }}>{s.text}</p>

              <div style={{ marginTop: 'clamp(8px,1.2vw,14px)', paddingTop: 'clamp(6px,0.9vw,10px)', borderTop: '1px solid #f1f5f4' }}>
                <div style={{ fontSize: 'clamp(6px, 0.72vw, 8.5px)', fontWeight: 700, letterSpacing: '0.05em', color: '#94a3b8', textTransform: 'uppercase' }}>
                  {'response' in s && s.response ? '1 response' : 'No responses'}
                </div>
                {'response' in s && s.response && (
                  <div style={{ marginTop: 6, background: '#f8fafc', borderRadius: 9, padding: 'clamp(5px,0.8vw,8px) clamp(7px,0.9vw,10px)' }}>
                    <div style={{ fontSize: 'clamp(7px, 0.85vw, 10px)', lineHeight: 1.45, color: '#334155' }}>{s.response.text}</div>
                    <div style={{ fontSize: 'clamp(6px, 0.72vw, 8.5px)', color: '#94a3b8', marginTop: 3 }}>{s.response.date}</div>
                  </div>
                )}
                <div style={{ marginTop: 7, border: '1.5px solid #22C55E', color: '#16A34A', borderRadius: 9, padding: 'clamp(4px,0.65vw,7px)', textAlign: 'center', fontSize: 'clamp(7.5px, 0.9vw, 10.5px)', fontWeight: 600 }}>
                  Add a response
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'clamp(6px,0.9vw,9px) clamp(8px,1.1vw,12px)', borderTop: '1px solid #e5e7eb', background: '#f9fafb' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 'clamp(7.5px, 0.9vw, 10.5px)', color: '#64748b', opacity: shown === 0 ? 0.35 : 1 }}>
            <ChevronLeft size={11} /> Previous
          </span>
          <span style={{ display: 'flex', gap: 5 }}>
            {STOPS.map((_, i) => (
              <span key={i} style={{ width: 6, height: 6, borderRadius: 999, background: i === shown ? '#16A34A' : i < shown ? '#86EFAC' : '#d1d5db', transition: 'background 0.3s' }} />
            ))}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, background: '#16A34A', color: '#fff', borderRadius: 7, padding: 'clamp(3px,0.5vw,5px) clamp(7px,0.9vw,10px)', fontSize: 'clamp(7.5px, 0.9vw, 10.5px)', fontWeight: 600 }}>
            {shown === STOPS.length - 1 ? 'Finish' : <>Next <ChevronRight size={11} /></>}
          </span>
        </div>
      </motion.div>
    </DemoFrame>
  )
}
