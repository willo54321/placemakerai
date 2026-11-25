'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, type MotionValue } from 'framer-motion'
import { Download } from 'lucide-react'
import DemoFrame from './DemoFrame'

/**
 * The AI "Feedback Themes" chart (src/app/projects/[id]/analytics.tsx →
 * ThemeBarChart), rebuilt as live DOM: each theme's stacked bar grows out from
 * the left on scroll, by sentiment. Faithful sentiment colours.
 */

// analytics.tsx SENTIMENT_COLORS
const OBJECT = '#dc2626'
const NEUTRAL = '#64748b'
const SUPPORT = '#059669'

type Theme = { label: string; object: number; neutral: number; support: number }
const THEMES: Theme[] = [
  { label: 'HGV movements & school-run safety', object: 11, neutral: 2, support: 1 },
  { label: 'Working hours & construction noise', object: 9, neutral: 3, support: 1 },
  { label: 'Mud, dust & road cleanliness', object: 7, neutral: 2, support: 0 },
  { label: 'Site conduct & management', object: 5, neutral: 2, support: 1 },
  { label: 'Scheme design & infrastructure', object: 4, neutral: 3, support: 2 },
  { label: 'Property damage & condition', object: 4, neutral: 1, support: 0 },
  { label: 'Support for the scheme', object: 0, neutral: 1, support: 4 },
]
const MAX = Math.max(...THEMES.map(t => t.object + t.neutral + t.support))

function Row({ p, t, at, reduced }: { p: MotionValue<number>; t: Theme; at: number; reduced: boolean }) {
  const total = t.object + t.neutral + t.support
  const sx = useTransform(p, [at, at + 0.14], [0, 1])
  const segs = [
    { v: t.object, c: OBJECT },
    { v: t.neutral, c: NEUTRAL },
    { v: t.support, c: SUPPORT },
  ].filter(s => s.v > 0)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ width: '38%', flex: 'none', fontSize: 'clamp(8px, 0.92vw, 11px)', color: '#334155', textAlign: 'right', lineHeight: 1.15 }}>{t.label}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <motion.div
          style={{
            display: 'flex',
            height: 'clamp(10px, 1.5vw, 15px)',
            width: `${(total / MAX) * 100}%`,
            borderRadius: 4,
            overflow: 'hidden',
            transformOrigin: 'left',
            ...(reduced ? {} : { scaleX: sx }),
          }}
        >
          {segs.map((s, i) => (
            <div key={i} style={{ width: `${(s.v / total) * 100}%`, background: s.c }} />
          ))}
        </motion.div>
      </div>
    </div>
  )
}

export default function ThemesChartDemo({ progress }: { progress?: MotionValue<number> } = {}) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.55'] })
  // A pinned parent (PlatformStory) plays the demo itself instead of page scroll.
  const p = progress ?? scrollYProgress
  const headO = useTransform(p, [0, 0.14], [0, 1])

  return (
    <DemoFrame url="platform.placemakerai.io" aspect="16 / 11" progressRef={ref} still={!!progress}>
      <div style={{ position: 'absolute', inset: 0, background: '#fff', padding: 'clamp(14px, 2.4vw, 26px)', display: 'flex', flexDirection: 'column' }}>
        <motion.div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 'clamp(12px, 2vw, 20px)', ...(reduced ? {} : { opacity: headO }) }}>
          <div>
            <div style={{ fontSize: 'clamp(11px, 1.4vw, 16px)', fontWeight: 700, color: '#0B2818' }}>Feedback themes</div>
            <div style={{ fontSize: 'clamp(8px, 0.95vw, 11px)', color: '#94a3b8', marginTop: 2 }}>7 themes identified across 45 responses</div>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'clamp(8px, 0.9vw, 10.5px)', fontWeight: 600, color: '#475569', border: '1px solid #e2e8f0', borderRadius: 7, padding: '4px 9px', flex: 'none' }}>
            <Download size={12} /> Export PNG
          </span>
        </motion.div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 'clamp(8px, 1.5vw, 15px)' }}>
          {THEMES.map((t, i) => (
            <Row key={t.label} p={p} t={t} at={0.14 + i * 0.07} reduced={reduced} />
          ))}
        </div>

        <div style={{ display: 'flex', gap: 'clamp(10px, 2vw, 22px)', marginTop: 'clamp(10px, 1.6vw, 18px)', paddingLeft: '38%' }}>
          {[['Object', OBJECT], ['Neutral', NEUTRAL], ['Support', SUPPORT]].map(([label, c]) => (
            <span key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'clamp(8px, 0.9vw, 10.5px)', color: '#64748b' }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: c as string }} />
              {label}
            </span>
          ))}
        </div>
      </div>
    </DemoFrame>
  )
}
