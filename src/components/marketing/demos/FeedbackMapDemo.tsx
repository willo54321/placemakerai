'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, useMotionValue, useMotionValueEvent, animate, type MotionValue } from 'framer-motion'
import { Lightbulb, ThumbsDown, ThumbsUp, MessageCircle, Plus, Pentagon } from 'lucide-react'
import DemoFrame from './DemoFrame'
import MapBase from './MapBase'

/**
 * The interactive feedback map, rebuilt as live DOM over the real satellite base
 * (MapBase). The panel, category chips, toggles, pin shapes/glyphs and the
 * published-pin popup are the product's own. Scrolling fills the map: pins drop
 * in one by one (the panel's category counts tick up with them), a resident
 * draws an area, then a comment opens. In the hero the panel and buttons appear
 * on load and the map starts empty; page scroll then populates it. Elsewhere the
 * whole scene assembles off the frame's own scroll. Reduced-motion shows the
 * finished scene.
 */

// Product category language (src/app/embed/[id]/EmbedExperience.tsx + map-pin-icons.ts)
export const CATS = {
  question: { label: 'An idea or question', color: '#F59E0B', bg: '#FEF3C7', Icon: Lightbulb },
  negative: { label: 'Negative', color: '#EF4444', bg: '#FEE2E2', Icon: ThumbsDown },
  positive: { label: 'Positive', color: '#10B981', bg: '#D1FAE5', Icon: ThumbsUp },
  comment: { label: 'Comment', color: '#6366F1', bg: '#E0E7FF', Icon: MessageCircle },
} as const
export type CatId = keyof typeof CATS

// The product's exact pin glyphs (map-pin-icons.ts → CATEGORY_ICONS)
const GLYPH: Record<CatId, ReactNode> = {
  question: (
    <>
      <circle cx="24" cy="14" r="2.5" fill="#F59E0B" />
      <rect x="21.5" y="18" width="5" height="11" rx="2" fill="#F59E0B" />
    </>
  ),
  negative: <path d="M18 16L30 28M30 16L18 28" stroke="#EF4444" strokeWidth="4" strokeLinecap="round" />,
  positive: <path d="M15 22L21 28L33 16" stroke="#10B981" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  comment: (
    <>
      <circle cx="17" cy="22" r="2.5" fill="#6366F1" />
      <circle cx="24" cy="22" r="2.5" fill="#6366F1" />
      <circle cx="31" cy="22" r="2.5" fill="#6366F1" />
    </>
  ),
}

// The product's exact pin shape (map-pin-icons.ts → createPinIcon), at the
// product's size: 44px wide on the real map. The demo's satellite base renders
// at real scale, so a desktop-width frame gets the full 44px; narrower frames
// scale down with the viewport.
const PIN_W = 'clamp(22px, 3.05vw, 44px)'
export function ProductPin({ cat, width = PIN_W }: { cat: CatId; width?: string }) {
  return (
    <svg viewBox="0 0 48 58" style={{ width, height: 'auto', display: 'block', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.3))' }}>
      <path d="M24 2C12.95 2 4 10.95 4 22c0 14.25 20 32 20 32s20-17.75 20-32c0-11.05-8.95-20-20-20z" fill={CATS[cat].color} />
      <circle cx="24" cy="22" r="14" fill="#fff" />
      {GLYPH[cat]}
    </svg>
  )
}

// On the housing, clear of the left panel, the top-right controls and the
// comment popup. `at` is when each lands (0–1 of the populate phase), ordered
// so the map fills from scattered points rather than sweeping one way.
const PINS: { x: number; y: number; cat: CatId; at: number }[] = [
  { x: 50, y: 56, cat: 'positive', at: 0.0 },
  { x: 31, y: 60, cat: 'negative', at: 0.05 },
  { x: 60, y: 63, cat: 'comment', at: 0.1 },
  { x: 40, y: 67, cat: 'question', at: 0.15 },
  { x: 45, y: 46, cat: 'positive', at: 0.2 },
  { x: 54, y: 80, cat: 'positive', at: 0.25 },
  { x: 23, y: 78, cat: 'negative', at: 0.3 },
  { x: 36, y: 48, cat: 'comment', at: 0.35 },
  { x: 47, y: 74, cat: 'negative', at: 0.4 },
  { x: 66, y: 57, cat: 'positive', at: 0.44 },
  { x: 37, y: 84, cat: 'question', at: 0.48 },
  { x: 28, y: 70, cat: 'positive', at: 0.52 },
  { x: 59, y: 54, cat: 'question', at: 0.56 },
  { x: 62, y: 76, cat: 'positive', at: 0.6 },
  { x: 19, y: 64, cat: 'comment', at: 0.64 },
  { x: 42, y: 92, cat: 'comment', at: 0.68 },
  { x: 52, y: 64, cat: 'negative', at: 0.72 },
  { x: 30, y: 88, cat: 'positive', at: 0.76 },
  { x: 58, y: 90, cat: 'question', at: 0.8 },
  { x: 34, y: 76, cat: 'positive', at: 0.85 },
  { x: 68, y: 70, cat: 'comment', at: 0.9 },
  { x: 25, y: 92, cat: 'question', at: 1.0 },
]
// A resident's drawn area on the open field east of the estate (map %).
const AREA = 'M 76.9 57.9 L 85.2 46.1 L 89.9 53.7 L 88.6 70.4 L 81.3 73.8 L 76.5 70.4 Z'

// Phases of the scene, as fractions of its progress.
type Phases = { panel: [number, number]; pins: [number, number]; area: [number, number]; comment: [number, number] }
const HERO: Phases = { panel: [0, 1], pins: [0.02, 0.7], area: [0.6, 0.8], comment: [0.82, 0.96] }
const SCROLL: Phases = { panel: [0, 0.16], pins: [0.18, 0.58], area: [0.52, 0.66], comment: [0.64, 0.78] }
const landAt = (ph: Phases, at: number) => ph.pins[0] + at * (ph.pins[1] - ph.pins[0])

function Pin({ p, x, y, cat, at, reduced }: { p: MotionValue<number>; x: number; y: number; cat: CatId; at: number; reduced: boolean }) {
  const y1 = useTransform(p, [at, at + 0.06], [-26, 0])
  const op = useTransform(p, [at - 0.01, at + 0.04], [0, 1])
  const sc = useTransform(p, [at, at + 0.07], [0.4, 1])
  return (
    <motion.div
      style={{
        position: 'absolute',
        left: `${x}%`,
        top: `${y}%`,
        translateX: '-50%',
        translateY: '-100%',
        transformOrigin: 'bottom center',
        ...(reduced ? {} : { y: y1, opacity: op, scale: sc }),
      }}
    >
      <ProductPin cat={cat} />
    </motion.div>
  )
}

function Toggle() {
  return (
    <span style={{ width: 28, height: 17, borderRadius: 999, background: '#16A34A', position: 'relative', flex: 'none' }}>
      <span style={{ position: 'absolute', top: 2, right: 2, width: 13, height: 13, borderRadius: 999, background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,0.2)' }} />
    </span>
  )
}

export default function FeedbackMapDemo({ trigger = 'scroll' }: { trigger?: 'scroll' | 'hero' }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const hero = trigger === 'hero'
  const ph = hero ? HERO : SCROLL

  // Elsewhere: everything runs off the frame's own passage up the viewport.
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.5'] })
  // Hero: page scroll fills the map. Filling starts once the frame is well on
  // screen (at once on desktop; after the long hero text on phones) and is
  // complete after scrolling ~85% of the frame's height.
  const { scrollY } = useScroll()
  const [span, setSpan] = useState({ start: 0, travel: 700 })
  useEffect(() => {
    if (!hero) return
    const measure = () => {
      const el = ref.current
      if (!el) return
      const top = el.getBoundingClientRect().top + window.scrollY
      setSpan({ start: Math.max(0, top - window.innerHeight * 0.6), travel: Math.max(240, el.offsetHeight * 0.85) })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [hero])
  const heroP = useTransform(scrollY, v => Math.min(1, Math.max(0, (v - span.start) / span.travel)))
  const done = useMotionValue(1)
  const p = reduced ? done : hero ? heroP : scrollYProgress

  // Hero chrome (panel + buttons) plays once on load. Not stopped in effect
  // cleanup: React dev double-runs effects, which would freeze it half-way.
  const introP = useMotionValue(reduced ? 1 : 0)
  useEffect(() => {
    if (!hero || reduced) return
    animate(introP, 1, { duration: 0.9, ease: [0.19, 1, 0.22, 1], delay: 0.25 })
  }, [hero, reduced, introP])
  const chrome = hero ? introP : p

  const panelX = useTransform(chrome, ph.panel, [-18, 0])
  const panelO = useTransform(chrome, ph.panel, [0, 1])
  const btnX = useTransform(chrome, ph.panel, [20, 0])
  const btnO = useTransform(chrome, ph.panel, [0, 1])
  const areaLen = useTransform(p, ph.area, [0, 1])
  const areaFill = useTransform(p, [ph.area[1] - 0.04, ph.area[1] + 0.02], [0, 0.22])
  const areaO = useTransform(p, [ph.area[0] - 0.01, ph.area[0] + 0.01], [0, 1])
  const commentO = useTransform(p, ph.comment, [0, 1])
  const commentY = useTransform(p, ph.comment, [8, 0])
  const commentS = useTransform(p, ph.comment, [0.94, 1])

  // The panel's counts follow the pins that have landed.
  const landedNow = (v: number) => PINS.filter(pin => v >= landAt(ph, pin.at) + 0.02).length
  const [landed, setLanded] = useState(reduced ? PINS.length : 0)
  useMotionValueEvent(p, 'change', v => {
    const n = landedNow(v)
    setLanded(prev => (prev === n ? prev : n))
  })
  const shownPins = [...PINS].sort((a, b) => a.at - b.at).slice(0, landed)

  return (
    <DemoFrame url="yourproject.co.uk" progressRef={ref} aspect="16 / 10" still={hero}>
      <MapBase />

      {/* Feedback Map panel — product markup */}
      <motion.div
        style={{
          position: 'absolute',
          top: '5%',
          left: '3.5%',
          width: '41%',
          minWidth: 176,
          maxWidth: 230,
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 12px 34px -12px rgba(10,41,25,0.5)',
          ...(reduced ? {} : { x: panelX, opacity: panelO }),
        }}
      >
        <div style={{ background: '#16A34A', padding: '10px 12px' }}>
          <div style={{ color: '#fff', fontWeight: 700, fontSize: 'clamp(10px, 1.15vw, 14px)', lineHeight: 1.1 }}>Feedback Map</div>
          <div style={{ color: 'rgba(255,255,255,0.82)', fontSize: 'clamp(7px, 0.82vw, 9.5px)', marginTop: 2 }}>Click feedback to view details or add your own</div>
        </div>
        <div style={{ background: '#fff', padding: '9px 9px', display: 'grid', gap: 6 }}>
          {(Object.keys(CATS) as CatId[]).map(id => {
            const c = CATS[id]
            const n = shownPins.filter(pin => pin.cat === id).length
            return (
              <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 6px', border: '1px solid #f1f5f4', borderRadius: 10, minWidth: 0 }}>
                <span style={{ width: 23, height: 23, borderRadius: 7, background: c.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
                  <c.Icon size={13} style={{ color: c.color }} strokeWidth={2.2} />
                </span>
                <div style={{ flex: '1 1 0', minWidth: 0, overflow: 'hidden' }}>
                  <div style={{ fontSize: 'clamp(7.5px, 0.88vw, 10.5px)', fontWeight: 600, color: '#243', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.label}</div>
                  <div style={{ fontSize: 'clamp(6.5px, 0.76vw, 9px)', color: '#94a3b8' }}>{n} {n === 1 ? 'item' : 'items'}</div>
                </div>
                <Toggle />
              </div>
            )
          })}
        </div>
      </motion.div>

      {/* top-right controls — product buttons */}
      <motion.div style={{ position: 'absolute', top: '5%', right: '3.5%', display: 'flex', flexDirection: 'column', gap: 7, alignItems: 'flex-end', ...(reduced ? {} : { x: btnX, opacity: btnO }) }}>
        <span style={{ background: '#16A34A', color: '#fff', borderRadius: 9, padding: '6px 12px', fontSize: 'clamp(7.5px, 0.92vw, 11px)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, boxShadow: '0 6px 16px -7px rgba(10,41,25,0.55)' }}>
          <Plus size={13} strokeWidth={2.6} /> Add Pin
        </span>
        <span style={{ background: '#fff', color: '#243', borderRadius: 9, padding: '6px 12px', fontSize: 'clamp(7.5px, 0.92vw, 11px)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, boxShadow: '0 6px 16px -8px rgba(10,41,25,0.45)' }}>
          <Pentagon size={13} strokeWidth={2.2} /> Draw Area
        </span>
      </motion.div>

      {/* a resident's drawn area — product area styling (category colour, light fill) */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} aria-hidden>
        <motion.path
          d={AREA}
          stroke={CATS.comment.color}
          strokeWidth={2.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          fill={CATS.comment.color}
          style={reduced ? { fillOpacity: 0.22 } : { pathLength: areaLen, fillOpacity: areaFill, opacity: areaO }}
        />
      </svg>

      {/* pins */}
      {PINS.map((pin, i) => (
        <Pin key={i} p={p} x={pin.x} y={pin.y} cat={pin.cat} at={landAt(ph, pin.at)} reduced={reduced} />
      ))}

      {/* published-pin popup — product styling */}
      <motion.div
        style={{
          position: 'absolute',
          left: '48%',
          top: '34%',
          width: '31%',
          minWidth: 148,
          maxWidth: 240,
          background: '#fff',
          borderRadius: 10,
          padding: '9px 11px',
          boxShadow: '0 14px 34px -10px rgba(10,41,25,0.5)',
          ...(reduced ? { opacity: 1 } : { opacity: commentO, y: commentY, scale: commentS }),
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
          <span style={{ fontSize: 'clamp(6.5px, 0.8vw, 9px)', fontWeight: 700, color: '#059669', background: '#D1FAE5', borderRadius: 999, padding: '1px 8px' }}>Positive</span>
          <span style={{ fontSize: 'clamp(6.5px, 0.78vw, 8.5px)', color: '#94a3b8' }}>12&nbsp;Nov&nbsp;2026</span>
          <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 'clamp(6.5px, 0.78vw, 8.5px)', color: '#94a3b8' }}>
            <ThumbsUp size={9} /> 12
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 'clamp(7.5px, 0.88vw, 10px)', lineHeight: 1.4, color: '#44524a' }}>
          Please keep the mature oaks along this footpath — they screen the whole close.
        </p>
      </motion.div>

    </DemoFrame>
  )
}
