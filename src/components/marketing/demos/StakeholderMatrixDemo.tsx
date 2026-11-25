'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, type MotionValue } from 'framer-motion'
import DemoFrame from './DemoFrame'

/**
 * The stakeholder power/interest matrix (src/app/projects/[id]/stakeholders.tsx),
 * rebuilt as live DOM: the quadrants and axes draw in, then each stakeholder dot
 * flies from the centre to its position and its label fades in — so the matrix
 * assembles itself on scroll. Faithful quadrants, axes and stance colours.
 */

const STANCE = {
  supporter: '#16A34A',
  opposed: '#DC2626',
  neutral: '#64748B',
  undecided: '#D97706',
} as const
type Stance = keyof typeof STANCE

const QUADRANTS = [
  { label: 'Keep satisfied', hint: 'High influence · low interest', bg: 'rgba(254,243,199,0.55)', at: [0, 0] },
  { label: 'Manage closely', hint: 'High influence · high interest', bg: 'rgba(220,252,231,0.6)', at: [1, 0] },
  { label: 'Monitor', hint: 'Low influence · low interest', bg: 'rgba(248,250,252,0.9)', at: [0, 1] },
  { label: 'Keep informed', hint: 'Low influence · high interest', bg: 'rgba(219,234,254,0.5)', at: [1, 1] },
]

// Fictional stakeholders (example only), positioned by interest (x) / influence (y, high = top).
const DOTS: { name: string; x: number; y: number; stance: Stance; at: number }[] = [
  { name: 'Cllr Doyle', x: 74, y: 20, stance: 'supporter', at: 0.3 },
  { name: 'Cllr Obi', x: 82, y: 30, stance: 'opposed', at: 0.36 },
  { name: 'Sarah Bell MP', x: 26, y: 18, stance: 'neutral', at: 0.42 },
  { name: 'Parish Council', x: 34, y: 30, stance: 'supporter', at: 0.47 },
  { name: 'Residents’ Assoc.', x: 78, y: 62, stance: 'opposed', at: 0.52 },
  { name: 'Teresa Okafor', x: 64, y: 72, stance: 'supporter', at: 0.57 },
  { name: 'A. Whitcombe', x: 70, y: 82, stance: 'undecided', at: 0.62 },
  { name: 'Dave McAllister', x: 28, y: 70, stance: 'neutral', at: 0.67 },
  { name: 'Rowan Harris', x: 20, y: 82, stance: 'neutral', at: 0.72 },
]

function Dot({ p, x, y, name, stance, at, reduced }: { p: MotionValue<number>; x: number; y: number; name: string; stance: Stance; at: number; reduced: boolean }) {
  const dx = useTransform(p, [at, at + 0.14], [50 - x, 0])
  const dy = useTransform(p, [at, at + 0.14], [50 - y, 0])
  const op = useTransform(p, [at, at + 0.08], [0, 1])
  const sc = useTransform(p, [at, at + 0.14], [0.2, 1])
  const labelO = useTransform(p, [at + 0.08, at + 0.2], [0, 1])
  return (
    <motion.div style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, translateX: '-50%', translateY: '-50%', ...(reduced ? {} : { x: dx, y: dy }) }}>
      <motion.div style={{ display: 'flex', alignItems: 'center', gap: 5, ...(reduced ? {} : { opacity: op }) }}>
        <motion.span style={{ width: 11, height: 11, borderRadius: 999, background: STANCE[stance], boxShadow: '0 1px 3px rgba(0,0,0,0.25)', flex: 'none', ...(reduced ? {} : { scale: sc }) }} />
        <motion.span
          style={{
            fontSize: 'clamp(7px, 0.82vw, 10px)',
            fontWeight: 600,
            color: '#334155',
            background: 'rgba(255,255,255,0.9)',
            borderRadius: 5,
            padding: '1px 5px',
            whiteSpace: 'nowrap',
            ...(reduced ? {} : { opacity: labelO }),
          }}
        >
          {name}
        </motion.span>
      </motion.div>
    </motion.div>
  )
}

export default function StakeholderMatrixDemo({ progress }: { progress?: MotionValue<number> } = {}) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.55'] })
  // A pinned parent (PlatformStory) plays the demo itself instead of page scroll.
  const p = progress ?? scrollYProgress

  const gridO = useTransform(p, [0, 0.18], [0, 1])
  const gridS = useTransform(p, [0, 0.2], [0.96, 1])
  const vLine = useTransform(p, [0.12, 0.3], [0, 1])
  const hLine = useTransform(p, [0.16, 0.34], [0, 1])

  return (
    <DemoFrame url="platform.placemakerai.io" aspect="16 / 10" progressRef={ref} still={!!progress}>
      <div style={{ position: 'absolute', inset: 0, background: '#fff', padding: 'clamp(12px, 2.2vw, 22px)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 'clamp(8px,1.4vw,14px)' }}>
          <span style={{ width: 8, height: 8, borderRadius: 999, background: '#16A34A' }} />
          <span style={{ fontSize: 'clamp(10px, 1.3vw, 15px)', fontWeight: 700, color: '#0B2818' }}>Power / interest matrix</span>
          <span style={{ marginLeft: 'auto', fontSize: 'clamp(7px, 0.85vw, 10px)', color: '#94a3b8' }}>9 of 9 mapped</span>
        </div>

        <div style={{ flex: 1, display: 'flex', gap: 8, minHeight: 0 }}>
          <span style={{ fontSize: 'clamp(7px,0.8vw,10px)', fontWeight: 600, color: '#64748b', writingMode: 'vertical-rl', transform: 'rotate(180deg)', alignSelf: 'center' }}>Influence →</span>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <motion.div
              style={{
                position: 'relative',
                flex: 1,
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                overflow: 'hidden',
                ...(reduced ? {} : { opacity: gridO, scale: gridS }),
              }}
            >
              {/* quadrant tints + labels */}
              {QUADRANTS.map(q => (
                <div
                  key={q.label}
                  style={{
                    position: 'absolute',
                    width: '50%',
                    height: '50%',
                    left: q.at[0] ? '50%' : 0,
                    top: q.at[1] ? '50%' : 0,
                    background: q.bg,
                    padding: 'clamp(5px,0.9vw,10px)',
                  }}
                >
                  <div style={{ fontSize: 'clamp(7.5px,0.9vw,11px)', fontWeight: 700, color: '#334155' }}>{q.label}</div>
                  <div style={{ fontSize: 'clamp(6px,0.72vw,8.5px)', color: '#94a3b8', marginTop: 1 }}>{q.hint}</div>
                </div>
              ))}
              {/* axes */}
              <motion.div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#cbd5e1', transformOrigin: 'top', ...(reduced ? {} : { scaleY: vLine }) }} />
              <motion.div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: '#cbd5e1', transformOrigin: 'left', ...(reduced ? {} : { scaleX: hLine }) }} />
              {/* dots */}
              {DOTS.map(d => (
                <Dot key={d.name} p={p} x={d.x} y={d.y} name={d.name} stance={d.stance} at={d.at} reduced={reduced} />
              ))}
            </motion.div>
            <div style={{ textAlign: 'center', marginTop: 5, fontSize: 'clamp(7px,0.8vw,10px)', fontWeight: 600, color: '#64748b' }}>Interest →</div>
          </div>
        </div>

        {/* legend */}
        <div style={{ display: 'flex', gap: 'clamp(8px,1.6vw,18px)', marginTop: 'clamp(6px,1vw,12px)', flexWrap: 'wrap' }}>
          {(Object.keys(STANCE) as Stance[]).map(s => (
            <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'clamp(7px,0.82vw,10px)', color: '#64748b', textTransform: 'capitalize' }}>
              <span style={{ width: 9, height: 9, borderRadius: 999, background: STANCE[s] }} />
              {s}
            </span>
          ))}
        </div>
      </div>
    </DemoFrame>
  )
}
