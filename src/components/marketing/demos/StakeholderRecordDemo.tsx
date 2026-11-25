'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, type MotionValue } from 'framer-motion'
import { Mail, CalendarDays, Phone, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import DemoFrame from './DemoFrame'

/**
 * A stakeholder record with its engagement log (src/app/projects/[id]/stakeholders.tsx),
 * rebuilt as live DOM: the correspondence streams in on scroll — emails, calls
 * and meetings logging against the contact one after another, newest first.
 * Email entries carry the "Email" source badge the product adds to CC-logged mail.
 */

type Kind = 'email-in' | 'email-out' | 'meeting' | 'call'
const KIND: Record<Kind, { Icon: typeof Mail; color: string; bg: string }> = {
  'email-in': { Icon: ArrowDownLeft, color: '#166534', bg: '#DCFCE7' },
  'email-out': { Icon: ArrowUpRight, color: '#1D4ED8', bg: '#DBEAFE' },
  meeting: { Icon: CalendarDays, color: '#B45309', bg: '#FEF3C7' },
  call: { Icon: Phone, color: '#6D28D9', bg: '#EDE9FE' },
}

type Entry = { kind: Kind; subject: string; note: string; date: string; email?: boolean }
const LOG: Entry[] = [
  { kind: 'email-in', subject: 'Re: revised working hours', note: 'Thank you for confirming the Saturday finish — that works for the ward.', date: '3 Nov', email: true },
  { kind: 'email-out', subject: 'Your query about the footpath oaks', note: 'We’ve asked the arboriculturist to confirm the trees can be retained.', date: '1 Nov', email: true },
  { kind: 'meeting', subject: 'Site walkaround with ward members', note: 'Walked the northern boundary; discussed the green buffer and screening.', date: '24 Oct' },
  { kind: 'email-in', subject: 'Introduction & initial questions', note: 'Residents have asked me about HGV routing and school-run timing.', date: '12 Oct', email: true },
  { kind: 'call', subject: 'Pre-consultation call', note: 'Briefed on the timeline; supportive of early engagement.', date: '2 Oct' },
]

function Row({ p, e, at, reduced, last }: { p: MotionValue<number>; e: Entry; at: number; reduced: boolean; last: boolean }) {
  const op = useTransform(p, [at, at + 0.1], [0, 1])
  const y = useTransform(p, [at, at + 0.12], [16, 0])
  const k = KIND[e.kind]
  return (
    <motion.div style={{ display: 'flex', gap: 10, ...(reduced ? {} : { opacity: op, y }) }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 'none' }}>
        <span style={{ width: 26, height: 26, borderRadius: 999, background: k.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <k.Icon size={13} style={{ color: k.color }} strokeWidth={2.2} />
        </span>
        {!last && <span style={{ width: 2, flex: 1, background: '#eef2f1', marginTop: 3 }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0, paddingBottom: 'clamp(9px,1.5vw,15px)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 'clamp(8px,0.98vw,11px)', fontWeight: 700, color: '#0B2818', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.subject}</span>
          {e.email && <span style={{ fontSize: 'clamp(6px,0.74vw,8.5px)', fontWeight: 700, color: '#6D28D9', background: '#EDE9FE', borderRadius: 999, padding: '1px 6px', flex: 'none' }}>Email</span>}
          <span style={{ marginLeft: 'auto', fontSize: 'clamp(6.5px,0.78vw,9px)', color: '#94a3b8', flex: 'none' }}>{e.date}</span>
        </div>
        <div style={{ fontSize: 'clamp(7.5px,0.88vw,10px)', color: '#64748b', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.note}</div>
      </div>
    </motion.div>
  )
}

export default function StakeholderRecordDemo() {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.55'] })
  const headO = useTransform(p, [0, 0.12], [0, 1])

  return (
    <DemoFrame url="platform.placemakerai.io" aspect="16 / 12" progressRef={ref}>
      <div style={{ position: 'absolute', inset: 0, background: '#fff', padding: 'clamp(14px,2.4vw,24px)', display: 'flex', flexDirection: 'column' }}>
        <motion.div style={{ display: 'flex', alignItems: 'center', gap: 11, paddingBottom: 'clamp(12px,2vw,18px)', borderBottom: '1px solid #f1f5f4', ...(reduced ? {} : { opacity: headO }) }}>
          <span style={{ width: 38, height: 38, borderRadius: 999, background: '#DCFCE7', color: '#166534', fontWeight: 700, fontSize: 'clamp(12px,1.5vw,16px)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>MD</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={{ fontSize: 'clamp(11px,1.4vw,16px)', fontWeight: 700, color: '#0B2818' }}>Cllr Margaret Doyle</span>
              <span style={{ fontSize: 'clamp(6.5px,0.8vw,9.5px)', fontWeight: 700, color: '#166534', background: '#DCFCE7', borderRadius: 999, padding: '1px 8px' }}>Supporter</span>
            </div>
            <div style={{ fontSize: 'clamp(7.5px,0.9vw,10.5px)', color: '#64748b', marginTop: 2 }}>Ward councillor · Ashfield · 12 interactions</div>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'clamp(7.5px,0.9vw,10.5px)', fontWeight: 600, color: '#fff', background: '#16A34A', borderRadius: 8, padding: '6px 11px', flex: 'none' }}>
            <Mail size={12} /> Log email
          </span>
        </motion.div>

        <div style={{ fontSize: 'clamp(7.5px,0.9vw,10px)', fontWeight: 600, color: '#64748b', margin: 'clamp(12px,1.8vw,16px) 0 clamp(8px,1.4vw,12px)' }}>Engagement log</div>
        <div style={{ flex: 1, minHeight: 0 }}>
          {LOG.map((e, i) => (
            <Row key={e.subject} p={p} e={e} at={0.14 + i * 0.1} reduced={reduced} last={i === LOG.length - 1} />
          ))}
        </div>
      </div>
    </DemoFrame>
  )
}
