'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, type MotionValue } from 'framer-motion'
import { Caveat } from 'next/font/google'
import { LayoutDashboard, MapPin, FileText, Inbox, Users, Sparkles, Phone, MessageSquare, CalendarClock, Mail, Play } from 'lucide-react'
import DemoFrame from './DemoFrame'
import MapBase from './MapBase'
import { ProductPin } from './FeedbackMapDemo'

/**
 * "Scattered → one record": scraps from the places project information really
 * lives (an Outlook email, a spreadsheet row, a handwritten paper form, a sticky
 * note, a voicemail, an exhibition comment card, a WhatsApp message) float
 * around one PlaceMaker window. Scrolling flies each into its real home in the
 * product — an enquiry row, the stakeholder record's details, its next action and
 * engagement log (call / other: logged by hand, as the product does today), a
 * questionnaire response and a map pin. The section pins while this plays.
 * Reduced-motion shows the finished window with no scraps.
 */

const hand = Caveat({ subsets: ['latin'], weight: ['500', '700'] })

type Id = 'email' | 'sheet' | 'card' | 'sticky' | 'paper' | 'voicemail' | 'chat'
// Flight order alternates sides; each gets an equal slot of the scroll.
const ORDER: Id[] = ['email', 'sheet', 'card', 'sticky', 'paper', 'voicemail', 'chat']
const FLY_START = 0.1
const FLY_STEP = 0.095
const FLY_LEN = 0.13
const flight = (id: Id) => {
  const a = FLY_START + ORDER.indexOf(id) * FLY_STEP
  return [a, a + FLY_LEN] as const
}
const arrive = (id: Id) => flight(id)[1]

// Scrap anchors (centre, % of the stage) and resting tilt, per layout.
const WIDE: Record<Id, { x: number; y: number; r: number }> = {
  email: { x: 10, y: 18, r: -4 },
  sheet: { x: 90, y: 16, r: 3 },
  card: { x: 91, y: 50, r: -3 },
  sticky: { x: 9, y: 50, r: 5 },
  paper: { x: 10, y: 82, r: -2 },
  voicemail: { x: 90, y: 83, r: 2 },
  chat: { x: 50, y: 6, r: -2 },
}
const NARROW: Record<Id, { x: number; y: number; r: number }> = {
  email: { x: 28, y: 7, r: -4 },
  sheet: { x: 72, y: 6, r: 3 },
  card: { x: 74, y: 18, r: -3 },
  sticky: { x: 24, y: 20, r: 5 },
  paper: { x: 29, y: 31, r: -2 },
  voicemail: { x: 72, y: 30, r: 2 },
  chat: { x: 52, y: 41, r: -2 },
}

const fs = (min: number, vw: number, max: number) => `clamp(${min}px, ${vw}vw, ${max}px)`

/* ---------------- the scraps (sources as they look in real life) ---------------- */

function EmailScrap() {
  return (
    <div style={{ width: 236, background: '#fff', borderRadius: 8, boxShadow: '0 14px 34px -14px rgba(10,41,25,0.45)', overflow: 'hidden', border: '1px solid #e3e7ec' }}>
      <div style={{ background: '#0F6CBD', color: '#fff', fontSize: 11, fontWeight: 600, padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
        <Mail size={12} /> Outlook — Inbox
      </div>
      <div style={{ padding: '9px 11px' }}>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#1f2937' }}>Peter Hale</div>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#0F6CBD', marginTop: 1 }}>Construction traffic on Milton Road</div>
        <div style={{ fontSize: 10.5, color: '#6b7280', marginTop: 4, lineHeight: 1.35 }}>Lorries were queuing past the school again this morning…</div>
      </div>
    </div>
  )
}

function SheetScrap() {
  const cell = { padding: '4px 6px', borderRight: '1px solid #d9dee3', whiteSpace: 'nowrap' as const, overflow: 'hidden', textOverflow: 'ellipsis' }
  return (
    <div style={{ width: 250, background: '#fff', borderRadius: 6, boxShadow: '0 14px 34px -14px rgba(10,41,25,0.45)', overflow: 'hidden', border: '1px solid #d9dee3', fontSize: 10.5 }}>
      <div style={{ background: '#217346', color: '#fff', fontWeight: 600, padding: '5px 9px', fontSize: 10.5 }}>stakeholders_v7_FINAL.xlsx</div>
      <div style={{ display: 'grid', gridTemplateColumns: '18px 1.3fr 1fr 1.2fr', color: '#6b7280', background: '#f3f4f6', borderBottom: '1px solid #d9dee3' }}>
        {['', 'A', 'B', 'C'].map(h => <div key={h} style={{ ...cell, textAlign: 'center' }}>{h}</div>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '18px 1.3fr 1fr 1.2fr', color: '#374151', borderBottom: '1px solid #e5e7eb' }}>
        <div style={{ ...cell, color: '#9ca3af', textAlign: 'center' }}>1</div>
        <div style={{ ...cell, fontWeight: 700 }}>Name</div>
        <div style={{ ...cell, fontWeight: 700 }}>Role</div>
        <div style={{ ...cell, fontWeight: 700 }}>Phone</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '18px 1.3fr 1fr 1.2fr', color: '#111827', outline: '2px solid #217346', outlineOffset: -2 }}>
        <div style={{ ...cell, color: '#9ca3af', textAlign: 'center' }}>14</div>
        <div style={cell}>Cllr M. Doyle</div>
        <div style={cell}>Ward cllr</div>
        <div style={cell}>01632 960001</div>
      </div>
    </div>
  )
}

function CardScrap() {
  return (
    <div style={{ width: 200, background: '#fffdf7', borderRadius: 6, boxShadow: '0 14px 30px -14px rgba(10,41,25,0.45)', border: '1px dashed #cbbf9f', padding: '10px 12px', position: 'relative' }}>
      <span style={{ position: 'absolute', top: -7, right: 14, width: 14, height: 14, borderRadius: 999, background: '#10B981', boxShadow: '0 1px 2px rgba(0,0,0,0.3)' }} />
      <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.04em', color: '#8a7d5c' }}>Exhibition comment card</div>
      <div className={hand.className} style={{ fontSize: 21, lineHeight: 1.05, color: '#1e3a8a', marginTop: 4 }}>Keep the footpath by the old oaks!</div>
      <div style={{ fontSize: 9.5, color: '#8a7d5c', marginTop: 4 }}>Placed on plan board 2</div>
    </div>
  )
}

function StickyScrap() {
  return (
    <div style={{ width: 150, height: 140, background: '#FDE68A', boxShadow: '0 16px 30px -14px rgba(120,90,0,0.5)', padding: '14px 14px', display: 'flex', alignItems: 'center' }}>
      <div className={hand.className} style={{ fontSize: 24, lineHeight: 1.05, color: '#3f3a1f' }}>Call Cllr Doyle back re: school run!!</div>
    </div>
  )
}

function PaperScrap() {
  return (
    <div style={{ width: 220, background: '#fff', boxShadow: '0 16px 34px -14px rgba(10,41,25,0.45)', padding: '12px 14px', border: '1px solid #e7e5e0', backgroundImage: 'repeating-linear-gradient(transparent 0 21px, #eef2f7 21px 22px)' }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: '#374151' }}>Consultation feedback form</div>
      <div style={{ fontSize: 9.5, color: '#6b7280', marginTop: 6 }}>1. Do you support the proposals?</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, fontSize: 9.5, color: '#374151' }}>
        <span className={hand.className} style={{ width: 13, height: 13, border: '1px solid #6b7280', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, color: '#1e3a8a', lineHeight: 0 }}>✓</span>
        Support
      </div>
      <div style={{ fontSize: 9.5, color: '#6b7280', marginTop: 6 }}>2. Comments</div>
      <div className={hand.className} style={{ fontSize: 20, lineHeight: 1.05, color: '#1e3a8a' }}>More trees on the green please</div>
    </div>
  )
}

function VoicemailScrap() {
  const bars = [6, 11, 8, 14, 9, 16, 7, 12, 10, 15, 6, 11, 8, 13, 7]
  return (
    <div style={{ width: 230, background: '#111827', color: '#fff', borderRadius: 16, boxShadow: '0 16px 34px -14px rgba(0,0,0,0.55)', padding: '10px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: '#9ca3af' }}>
        <Phone size={11} /> Voicemail · 0:42
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 7 }}>
        <span style={{ width: 22, height: 22, borderRadius: 999, background: '#22c55e', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Play size={11} fill="#fff" /></span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {bars.map((h, i) => <span key={i} style={{ width: 3, height: h, borderRadius: 2, background: i < 6 ? '#22c55e' : '#4b5563' }} />)}
        </span>
      </div>
      <div style={{ fontSize: 10.5, color: '#d1d5db', marginTop: 7, lineHeight: 1.35 }}>“Hi, it’s Margaret Doyle — residents are asking about lorries at school drop-off…”</div>
    </div>
  )
}

function ChatScrap() {
  return (
    <div style={{ width: 210, background: '#efeae2', borderRadius: 12, boxShadow: '0 14px 30px -14px rgba(10,41,25,0.45)', padding: '8px 9px' }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: '#075E54', marginBottom: 5 }}>WhatsApp · Cllr Doyle</div>
      <div style={{ background: '#fff', borderRadius: '0 8px 8px 8px', padding: '6px 8px', fontSize: 11, color: '#111827', lineHeight: 1.35 }}>
        Can we walk the site on Thursday? Happy to bring the school head.
        <div style={{ textAlign: 'right', fontSize: 9, color: '#9ca3af', marginTop: 2 }}>08:14</div>
      </div>
    </div>
  )
}

const SCRAPS: Record<Id, () => ReactNode> = {
  email: EmailScrap, sheet: SheetScrap, card: CardScrap, sticky: StickyScrap, paper: PaperScrap, voicemail: VoicemailScrap, chat: ChatScrap,
}

/* ---------------- animation helpers ---------------- */

type Delta = { dx: number; dy: number }

function Scrap({ id, p, anchor, deltas, narrow }: { id: Id; p: MotionValue<number>; anchor: { x: number; y: number; r: number }; deltas: React.RefObject<Record<string, Delta>>; narrow: boolean }) {
  const [a, b] = flight(id)
  const ease = (v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 }
  const x = useTransform(p, v => ease(v) * (deltas.current?.[id]?.dx ?? 0))
  const y = useTransform(p, v => ease(v) * (deltas.current?.[id]?.dy ?? 0) - Math.sin(ease(v) * Math.PI) * 40)
  const scale = useTransform(p, v => 1 - ease(v) * 0.78)
  const rotate = useTransform(p, v => anchor.r * (1 - ease(v)))
  const opacity = useTransform(p, [b - 0.03, b], [1, 0])
  const Body = SCRAPS[id]
  return (
    <div
      data-scrap={id}
      style={{ position: 'absolute', left: `${anchor.x}%`, top: `${anchor.y}%`, transform: `translate(-50%, -50%) scale(${narrow ? 0.62 : 1})`, zIndex: 3 }}
    >
      <motion.div style={{ x, y, scale, rotate, opacity }}>
        <div className="mkt-converge__bob" style={{ animationDelay: `${ORDER.indexOf(id) * -0.7}s` }}>
          <Body />
        </div>
      </motion.div>
    </div>
  )
}

/** A product element that appears (with a brief highlight) when its scrap lands. */
function Lands({ id, p, children, style }: { id: Id; p: MotionValue<number>; children: ReactNode; style?: React.CSSProperties }) {
  const t = arrive(id)
  const opacity = useTransform(p, [t - 0.02, t + 0.01], [0, 1])
  const scale = useTransform(p, [t - 0.02, t + 0.03], [0.92, 1])
  const glow = useTransform(p, [t, t + 0.02, t + 0.1], ['rgba(22,163,74,0)', 'rgba(22,163,74,0.16)', 'rgba(22,163,74,0)'])
  return (
    <motion.div data-target={id} style={{ ...style, opacity, scale, backgroundColor: glow, borderRadius: 7 }}>
      {children}
    </motion.div>
  )
}

function Count({ p, at, from, to }: { p: MotionValue<number>; at: number; from: number; to: number }) {
  const v = useTransform(p, x => String(x >= at ? to : from))
  return <motion.span>{v}</motion.span>
}

/* ---------------- the PlaceMaker window ---------------- */

const NAV = [
  { label: 'Overview', Icon: LayoutDashboard, active: true },
  { label: 'Map feedback', Icon: MapPin },
  { label: 'Feedback forms', Icon: FileText },
  { label: 'Enquiries', Icon: Inbox },
  { label: 'Stakeholders', Icon: Users },
  { label: 'AI analytics', Icon: Sparkles },
]

const panel: React.CSSProperties = { border: '1px solid #eef2f1', borderRadius: 10, padding: fs(6, 0.9, 11), display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, overflow: 'hidden', background: '#fff' }
const head: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, fontSize: fs(7.5, 0.82, 11), fontWeight: 700, color: '#0B2818', marginBottom: fs(4, 0.6, 8) }
const small: React.CSSProperties = { fontSize: fs(6.5, 0.7, 9.5), color: '#64748b' }
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, padding: `${fs(3, 0.45, 6)} 4px`, borderBottom: '1px solid #f1f5f4', fontSize: fs(6.5, 0.74, 10), color: '#334155', minWidth: 0 }
const ell: React.CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }
const badge = (bg: string, fg: string): React.CSSProperties => ({ fontSize: fs(5.5, 0.6, 8.5), fontWeight: 700, background: bg, color: fg, borderRadius: 999, padding: '1px 6px', flex: 'none' })

function Window({ p, reduced, narrow = false }: { p: MotionValue<number>; reduced: boolean; narrow?: boolean }) {
  const L = (id: Id, children: ReactNode, style?: React.CSSProperties) =>
    reduced ? <div style={style}>{children}</div> : <Lands id={id} p={p} style={style}>{children}</Lands>
  const C = (id: Id, from: number, to: number) => (reduced ? <>{to}</> : <Count p={p} at={arrive(id)} from={from} to={to} />)

  return (
    <DemoFrame url="platform.placemakerai.io" aspect={narrow ? '1 / 1' : '16 / 10'} still>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', background: '#f8faf9' }}>
        <div style={{ width: '19%', minWidth: 86, background: '#166534', padding: `${fs(8, 1.2, 14)} ${fs(5, 0.8, 10)}`, display: 'flex', flexDirection: 'column', gap: fs(2, 0.35, 5) }}>
          <div style={{ color: '#fff', fontWeight: 700, fontSize: fs(8, 0.95, 12.5), margin: `0 0 ${fs(4, 0.8, 10)} 4px`, ...ell }}>Ashfield Park</div>
          {NAV.map(n => (
            <div key={n.label} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: `${fs(3, 0.5, 6)} 5px`, borderRadius: 7, background: n.active ? 'rgba(255,255,255,0.16)' : 'transparent', color: n.active ? '#fff' : '#bfe0c9' }}>
              <n.Icon size={11} strokeWidth={2} style={{ flex: 'none' }} />
              <span style={{ fontSize: fs(6.5, 0.74, 10), fontWeight: n.active ? 600 : 500, ...ell }}>{n.label}</span>
            </div>
          ))}
        </div>

        <div style={{ flex: 1, minWidth: 0, padding: fs(6, 1.1, 14), display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: fs(5, 0.9, 11) }}>
          {/* Map feedback */}
          <div style={panel}>
            <div style={head}><MapPin size={12} color="#16A34A" /> Map feedback <span style={{ ...small, marginLeft: 'auto' }}>{C('card', 40, 41)} comments</span></div>
            <div style={{ position: 'relative', flex: 1, borderRadius: 7, overflow: 'hidden', minHeight: 40 }}>
              <MapBase zoom={15} />
              {[{ x: 30, y: 40, c: 'positive' as const }, { x: 62, y: 64, c: 'question' as const }, { x: 44, y: 78, c: 'negative' as const }].map((pin, i) => (
                <div key={i} style={{ position: 'absolute', left: `${pin.x}%`, top: `${pin.y}%`, transform: 'translate(-50%, -100%)' }}>
                  <ProductPin cat={pin.c} width={fs(10, 1.25, 18)} />
                </div>
              ))}
              <div style={{ position: 'absolute', left: '72%', top: '36%', transform: 'translate(-50%, -100%)' }}>
                {L('card', <ProductPin cat="positive" width={fs(13, 1.6, 23)} />, { padding: 3 })}
              </div>
            </div>
          </div>

          {/* Enquiries */}
          <div style={panel}>
            <div style={head}><Inbox size={12} color="#16A34A" /> Enquiries <span style={{ ...badge('#DCFCE7', '#15803D'), marginLeft: 'auto' }}>{C('email', 1, 2)} new</span></div>
            {L('email',
              <div style={{ ...row, borderBottom: 'none' }}>
                <span style={{ width: 6, height: 6, borderRadius: 999, background: '#16A34A', flex: 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: '#0B2818', ...ell }}>Peter Hale</div>
                  <div style={ell}>Construction traffic on Milton Road</div>
                </div>
                <span style={badge('#EFF6FF', '#1D4ED8')}>Email</span>
              </div>,
              { borderBottom: '1px solid #f1f5f4' },
            )}
            {[['Tom Reid', 'Affordable homes for local people', 'Form'], ['Ann Whitaker', 'Hedgerows on the north-east edge', 'Email']].map(([n, s, ch]) => (
              <div key={n} style={row}>
                <span style={{ width: 6, height: 6, flex: 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, ...ell }}>{n}</div>
                  <div style={{ ...ell, color: '#64748b' }}>{s}</div>
                </div>
                <span style={badge('#F1F5F9', '#475569')}>{ch}</span>
              </div>
            ))}
          </div>

          {/* Stakeholder record */}
          <div style={panel}>
            <div style={head}><Users size={12} color="#16A34A" /> Cllr Margaret Doyle</div>
            {L('sheet', <div style={{ ...small, ...ell, padding: '0 4px' }}>Ward councillor · 01632 960001</div>)}
            {L('sticky',
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, margin: `${fs(3, 0.5, 6)} 0`, padding: '3px 6px', background: '#FEF3C7', borderRadius: 6, fontSize: fs(6.5, 0.72, 9.5), color: '#92400E', fontWeight: 600, ...ell }}>
                <CalendarClock size={11} style={{ flex: 'none' }} /> Next action: call back re: school run
              </div>,
            )}
            <div style={{ ...small, fontWeight: 700, margin: `${fs(2, 0.3, 4)} 4px 0` }}>Engagement log</div>
            {L('chat',
              <div style={row}><MessageSquare size={11} color="#64748b" style={{ flex: 'none' }} /><span style={{ fontWeight: 600, flex: 'none' }}>Other</span><span style={ell}>WhatsApp: site walk on Thursday</span></div>,
            )}
            {L('voicemail',
              <div style={row}><Phone size={11} color="#64748b" style={{ flex: 'none' }} /><span style={{ fontWeight: 600, flex: 'none' }}>Call</span><span style={ell}>Voicemail: lorries at school drop-off</span></div>,
            )}
            <div style={row}><Users size={11} color="#64748b" style={{ flex: 'none' }} /><span style={{ fontWeight: 600, flex: 'none' }}>Meeting</span><span style={ell}>Introductory briefing</span></div>
          </div>

          {/* Questionnaire */}
          <div style={panel}>
            <div style={head}><FileText size={12} color="#16A34A" /> Consultation questionnaire <span style={{ ...small, marginLeft: 'auto' }}>{C('paper', 86, 87)}</span></div>
            {L('paper',
              <div style={{ ...row }}>
                <span style={badge('#FEF3C7', '#92400E')}>Paper</span>
                <span style={badge('#DCFCE7', '#15803D')}>Support</span>
                <span style={ell}>“More trees on the green please”</span>
              </div>,
            )}
            {[['Online', 'Support', 'Love the new footpath links'], ['Online', 'Neutral', 'What about school places?']].map(([src, st, t], i) => (
              <div key={i} style={row}>
                <span style={badge('#F1F5F9', '#475569')}>{src}</span>
                <span style={badge(st === 'Support' ? '#DCFCE7' : '#F1F5F9', st === 'Support' ? '#15803D' : '#475569')}>{st}</span>
                <span style={ell}>“{t}”</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DemoFrame>
  )
}

/* ---------------- the pinned stage ---------------- */

export default function ConvergeDemo() {
  const reduced = useReducedMotion() ?? false
  const track = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const deltas = useRef<Record<string, Delta>>({})
  const [narrow, setNarrow] = useState(false)
  const { scrollYProgress: raw } = useScroll({ target: track, offset: ['start start', 'end end'] })
  // Pass progress through a JS transform: opacity driven straight off useScroll
  // gets handed to the browser's native scroll timeline, which mis-maps inside
  // this sticky stage (landed items faded back out).
  const scrollYProgress = useTransform(raw, v => v)

  // Measure how far each scrap must travel to reach its target in the window.
  useLayoutEffect(() => {
    if (reduced) return
    const el = stage.current
    if (!el) return
    const measure = () => {
      setNarrow(el.offsetWidth < 900)
      const centre = (n: Element) => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
      const next: Record<string, Delta> = {}
      for (const id of ORDER) {
        const s = el.querySelector(`[data-scrap="${id}"]`)
        const t = el.querySelector(`[data-target="${id}"]`)
        if (!s || !t) continue
        const a = centre(s), b = centre(t)
        next[id] = { dx: b.x - a.x, dy: b.y - a.y }
      }
      deltas.current = next
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [reduced, narrow])

  if (reduced) {
    return (
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        <Window p={scrollYProgress} reduced />
      </div>
    )
  }

  const anchors = narrow ? NARROW : WIDE
  return (
    <div ref={track} className="mkt-converge">
      <div ref={stage} className="mkt-converge__stage">
        <div className="mkt-converge__window">
          <Window p={scrollYProgress} reduced={false} narrow={narrow} />
        </div>
        {ORDER.map(id => (
          <Scrap key={id} id={id} p={scrollYProgress} anchor={anchors[id]} deltas={deltas} narrow={narrow} />
        ))}
      </div>
    </div>
  )
}
