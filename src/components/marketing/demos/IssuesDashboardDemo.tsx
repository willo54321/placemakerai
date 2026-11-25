'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, type MotionValue } from 'framer-motion'
import { Volume2, Wind, Car, Home, ShieldAlert, Clock } from 'lucide-react'
import DemoFrame from './DemoFrame'

/**
 * The Construction issues dashboard (src/app/projects/[id]/issues.tsx), rebuilt
 * as live DOM: the category stat tiles count up on scroll, then recent reports
 * slide in with their open / resolved status. Faithful issue categories/colours
 * (EmbedExperience ISSUE_CATEGORIES).
 */

const TILES = [
  { label: 'Noise', n: 6, Icon: Volume2, color: '#EF4444', bg: '#FEE2E2' },
  { label: 'Dust', n: 4, Icon: Wind, color: '#F59E0B', bg: '#FEF3C7' },
  { label: 'Traffic & access', n: 6, Icon: Car, color: '#8B5CF6', bg: '#EDE9FE' },
  { label: 'Property damage', n: 3, Icon: Home, color: '#DC2626', bg: '#FEE2E2' },
  { label: 'Safety', n: 4, Icon: ShieldAlert, color: '#EF4444', bg: '#FEE2E2' },
  { label: 'Working hours', n: 3, Icon: Clock, color: '#6366F1', bg: '#E0E7FF' },
]

const REPORTS = [
  { who: 'Stefan Kowalski', what: 'Generator left running overnight on Orchard Close', status: 'Open', cat: 'Noise' },
  { who: 'Gary Truelove', what: 'Pallet delivery blocked the pavement before 8am', status: 'Open', cat: 'Traffic & access' },
  { who: 'Janet Cole', what: 'Mud across the junction after wet groundworks', status: 'Resolved', cat: 'Dust' },
]

function Counter({ p, to, at, reduced }: { p: MotionValue<number>; to: number; at: number; reduced: boolean }) {
  const v = useTransform(p, [at, at + 0.4], [0, to])
  const r = useTransform(v, x => Math.round(x))
  if (reduced) return <span>{to}</span>
  return <motion.span>{r}</motion.span>
}

function Tile({ p, t, at, reduced }: { p: MotionValue<number>; t: (typeof TILES)[number]; at: number; reduced: boolean }) {
  const op = useTransform(p, [at, at + 0.1], [0, 1])
  const y = useTransform(p, [at, at + 0.12], [14, 0])
  return (
    <motion.div style={{ border: '1px solid #eef2f1', borderRadius: 10, padding: 'clamp(8px,1.3vw,13px)', background: '#fcfdfc', ...(reduced ? {} : { opacity: op, y }) }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ width: 24, height: 24, borderRadius: 7, background: t.bg, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          <t.Icon size={13} style={{ color: t.color }} strokeWidth={2.2} />
        </span>
        <span style={{ fontSize: 'clamp(14px, 2vw, 22px)', fontWeight: 800, color: '#0B2818', lineHeight: 1 }}>
          <Counter p={p} to={t.n} at={at} reduced={reduced} />
        </span>
      </div>
      <div style={{ fontSize: 'clamp(7.5px, 0.9vw, 10.5px)', color: '#64748b', marginTop: 7, fontWeight: 500 }}>{t.label}</div>
    </motion.div>
  )
}

function Report({ p, r, at, reduced }: { p: MotionValue<number>; r: (typeof REPORTS)[number]; at: number; reduced: boolean }) {
  const op = useTransform(p, [at, at + 0.1], [0, 1])
  const x = useTransform(p, [at, at + 0.12], [16, 0])
  const resolved = r.status === 'Resolved'
  return (
    <motion.div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 'clamp(7px,1.1vw,10px) 2px', borderBottom: '1px solid #f1f5f4', ...(reduced ? {} : { opacity: op, x }) }}>
      <span style={{ fontSize: 'clamp(6.5px,0.78vw,9px)', fontWeight: 700, color: resolved ? '#166534' : '#B45309', background: resolved ? '#DCFCE7' : '#FEF3C7', borderRadius: 999, padding: '2px 8px', flex: 'none' }}>{r.status}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 'clamp(7.5px,0.92vw,10.5px)', fontWeight: 600, color: '#334155', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.what}</div>
        <div style={{ fontSize: 'clamp(6.5px,0.8vw,9.5px)', color: '#94a3b8' }}>{r.who} · {r.cat}</div>
      </div>
    </motion.div>
  )
}

export default function IssuesDashboardDemo({ progress }: { progress?: MotionValue<number> } = {}) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.55'] })
  // A pinned parent (PlatformStory) plays the demo itself instead of page scroll.
  const p = progress ?? scrollYProgress
  const headO = useTransform(p, [0, 0.12], [0, 1])

  return (
    <DemoFrame url="platform.placemakerai.io" aspect="16 / 11" progressRef={ref} still={!!progress}>
      <div style={{ position: 'absolute', inset: 0, background: '#fff', padding: 'clamp(14px,2.4vw,24px)', display: 'flex', flexDirection: 'column' }}>
        <motion.div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 'clamp(12px,2vw,18px)', ...(reduced ? {} : { opacity: headO }) }}>
          <span style={{ fontSize: 'clamp(11px,1.4vw,16px)', fontWeight: 700, color: '#0B2818' }}>Construction issues</span>
          <span style={{ fontSize: 'clamp(7px,0.85vw,10px)', fontWeight: 700, color: '#B45309', background: '#FEF3C7', borderRadius: 999, padding: '1px 8px' }}>18 open</span>
          <span style={{ fontSize: 'clamp(7px,0.85vw,10px)', fontWeight: 700, color: '#166534', background: '#DCFCE7', borderRadius: 999, padding: '1px 8px' }}>8 resolved</span>
        </motion.div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'clamp(7px,1.2vw,11px)' }}>
          {TILES.map((t, i) => (
            <Tile key={t.label} p={p} t={t} at={0.14 + i * 0.05} reduced={reduced} />
          ))}
        </div>

        <div style={{ fontSize: 'clamp(7.5px,0.9vw,10px)', fontWeight: 600, color: '#64748b', margin: 'clamp(12px,1.8vw,18px) 0 2px' }}>Recent reports</div>
        <div style={{ flex: 1 }}>
          {REPORTS.map((r, i) => (
            <Report key={r.what} p={p} r={r} at={0.45 + i * 0.08} reduced={reduced} />
          ))}
        </div>
      </div>
    </DemoFrame>
  )
}
