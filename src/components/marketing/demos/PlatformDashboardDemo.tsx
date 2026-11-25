'use client'

import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useMotionValue, useTransform, animate, useReducedMotion, type MotionValue } from 'framer-motion'
import { LayoutDashboard, MapPin, HardHat, FileText, Inbox, Sparkles, Users, Settings } from 'lucide-react'
import DemoFrame from './DemoFrame'

/**
 * The project management dashboard (platform.placemakerai.io overview), rebuilt
 * as a LIVE demo: on first view the figures count up, then a real-time activity
 * feed keeps arriving and the counters tick — so it reads like a live project,
 * not a one-shot reveal. The loop pauses off-screen and is disabled for
 * reduced-motion. Green sidebar + brand match the product.
 */

const NAV = [
  { label: 'Overview', Icon: LayoutDashboard, active: true },
  { label: 'Map feedback', Icon: MapPin },
  { label: 'Construction issues', Icon: HardHat },
  { label: 'Feedback forms', Icon: FileText },
  { label: 'Enquiries', Icon: Inbox },
  { label: 'AI analytics', Icon: Sparkles },
  { label: 'Stakeholders', Icon: Users },
  { label: 'Settings', Icon: Settings },
]

const NAMES = ['Rob Jennings', 'Priya Shah', 'D. Okonkwo', 'Janet Cole', 'Teresa Okafor', 'Stefan Kowalski']
const EVENTS: { dot: string; text: string; bumpComments?: boolean; bumpPending?: boolean }[] = [
  { dot: '#16A34A', text: 'Form response · Consultation questionnaire', bumpComments: true },
  { dot: '#F59E0B', text: 'Map comment · awaiting review', bumpComments: true, bumpPending: true },
  { dot: '#2563EB', text: 'New enquiry · {name}' },
  { dot: '#16A34A', text: 'Positive pin · “Keep the oaks on the footpath”', bumpComments: true },
  { dot: '#EF4444', text: 'Construction issue · Noise on Orchard Close' },
  { dot: '#8B5CF6', text: 'Stakeholder email logged · Cllr Doyle' },
  { dot: '#F59E0B', text: 'Map comment · access from Barton Road', bumpComments: true, bumpPending: true },
  { dot: '#16A34A', text: 'Form response · Travel questionnaire', bumpComments: true },
]
const TIMES = ['now', '1m', '4m', '9m', '16m']

const SEED = [
  { id: 1, dot: '#16A34A', text: 'Form response · Consultation questionnaire' },
  { id: 2, dot: '#F59E0B', text: 'Map comment · awaiting review' },
  { id: 3, dot: '#2563EB', text: 'New enquiry · Rob Jennings' },
  { id: 4, dot: '#16A34A', text: 'Form response · Consultation questionnaire' },
]

function Counter({ mv }: { mv: MotionValue<number> }) {
  const r = useTransform(mv, v => Math.round(v))
  return <motion.span>{r}</motion.span>
}

export default function PlatformDashboardDemo() {
  const reduced = useReducedMotion() ?? false
  const ref = useRef<HTMLDivElement>(null)
  const inView = useRef(false)
  const comments = useMotionValue(reduced ? 128 : 0)
  const pending = useMotionValue(reduced ? 4 : 0)
  const forms = useMotionValue(reduced ? 6 : 0)
  const [feed, setFeed] = useState(SEED)
  const nextId = useRef(100)

  useEffect(() => {
    if (reduced) return
    const node = ref.current
    if (!node) return
    let started = false
    let timer: ReturnType<typeof setInterval> | undefined

    const tick = () => {
      if (!inView.current) return
      const ev = EVENTS[Math.floor(Math.random() * EVENTS.length)]
      const text = ev.text.replace('{name}', NAMES[Math.floor(Math.random() * NAMES.length)])
      setFeed(f => [{ id: nextId.current++, dot: ev.dot, text }, ...f].slice(0, 5))
      if (ev.bumpComments) animate(comments, comments.get() + 1, { duration: 0.4 })
      if (ev.bumpPending) animate(pending, pending.get() + 1, { duration: 0.4 })
    }

    const io = new IntersectionObserver(
      entries => {
        inView.current = entries[0].isIntersecting
        if (entries[0].isIntersecting && !started) {
          started = true
          animate(comments, 128, { duration: 1.3, ease: 'easeOut' })
          animate(pending, 4, { duration: 1.1, ease: 'easeOut' })
          animate(forms, 6, { duration: 1, ease: 'easeOut' })
          timer = setInterval(tick, 2600)
        }
      },
      { threshold: 0.35 },
    )
    io.observe(node)
    return () => {
      io.disconnect()
      if (timer) clearInterval(timer)
    }
  }, [reduced, comments, pending, forms])

  return (
    <DemoFrame url="platform.placemakerai.io" aspect="16 / 10">
      <div ref={ref} style={{ position: 'absolute', inset: 0, background: '#fff', display: 'flex' }}>
        {/* sidebar */}
        <div style={{ width: '27%', minWidth: 112, background: '#166534', padding: 'clamp(10px,1.6vw,16px) clamp(8px,1.2vw,12px)', display: 'flex', flexDirection: 'column', gap: 'clamp(3px,0.5vw,5px)' }}>
          <div style={{ color: '#fff', fontWeight: 700, fontSize: 'clamp(8.5px,1vw,12px)', marginBottom: 'clamp(6px,1vw,10px)', paddingLeft: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Ashfield Park</div>
          {NAV.map(n => (
            <div key={n.label} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: 'clamp(4px,0.7vw,6px) 6px', borderRadius: 7, background: n.active ? 'rgba(255,255,255,0.16)' : 'transparent', color: n.active ? '#fff' : '#bfe0c9' }}>
              <n.Icon size={12} strokeWidth={2} style={{ flex: 'none' }} />
              <span style={{ fontSize: 'clamp(7px,0.85vw,10px)', fontWeight: n.active ? 600 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.label}</span>
            </div>
          ))}
        </div>

        {/* main */}
        <div style={{ flex: 1, minWidth: 0, padding: 'clamp(12px,2vw,22px)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 'clamp(11px,1.4vw,16px)', fontWeight: 700, color: '#0B2818' }}>Project overview</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 'clamp(7px,1.2vw,12px)', marginTop: 'clamp(10px,1.6vw,16px)' }}>
            {[{ mv: comments, label: 'Public comments' }, { mv: pending, label: 'Pending review' }, { mv: forms, label: 'Forms' }].map(s => (
              <div key={s.label} style={{ border: '1px solid #eef2f1', borderRadius: 10, padding: 'clamp(8px,1.3vw,14px)' }}>
                <div style={{ fontSize: 'clamp(16px,2.3vw,26px)', fontWeight: 800, color: '#0B2818', lineHeight: 1 }}>
                  <Counter mv={s.mv} />
                </div>
                <div style={{ fontSize: 'clamp(7px,0.85vw,10px)', color: '#64748b', marginTop: 6 }}>{s.label}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 'clamp(12px,1.8vw,18px) 0 2px' }}>
            <span style={{ fontSize: 'clamp(7.5px,0.9vw,10px)', fontWeight: 600, color: '#64748b' }}>Activity</span>
            {!reduced && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'clamp(6.5px,0.78vw,9px)', fontWeight: 700, color: '#16A34A' }}>
                <motion.span style={{ width: 6, height: 6, borderRadius: 999, background: '#16A34A' }} animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1.6, repeat: Infinity }} />
                Live
              </span>
            )}
          </div>
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <AnimatePresence initial={false}>
              {feed.map((a, i) => (
                <motion.div
                  key={a.id}
                  layout
                  initial={reduced ? false : { opacity: 0, height: 0, y: -4 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
                  style={{ overflow: 'hidden' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: 'clamp(6px,1vw,9px) 0', borderBottom: '1px solid #f1f5f4' }}>
                    <span style={{ width: 7, height: 7, borderRadius: 999, background: a.dot, flex: 'none' }} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 'clamp(7.5px,0.92vw,10.5px)', color: '#334155', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.text}</span>
                    <span style={{ fontSize: 'clamp(6.5px,0.78vw,9px)', color: i === 0 ? '#16A34A' : '#94a3b8', fontWeight: i === 0 ? 700 : 400, flex: 'none' }}>{TIMES[i]}</span>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </DemoFrame>
  )
}
