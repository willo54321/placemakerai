'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, type MotionValue } from 'framer-motion'
import { Search } from 'lucide-react'
import DemoFrame from './DemoFrame'

/**
 * The shared enquiry inbox (src/app/projects/[id]/enquiries), rebuilt as live
 * DOM: the enquiry threads slide in one by one on scroll, each with its sender,
 * subject, preview and status. New / Replied / Email channel like the product.
 */

type Enquiry = { initial: string; tint: string; ink: string; name: string; subject: string; preview: string; time: string; status: 'New' | 'Replied'; unread?: boolean; channel?: string }
const ENQUIRIES: Enquiry[] = [
  { initial: 'R', tint: '#DBEAFE', ink: '#1D4ED8', name: 'Rob Jennings', subject: 'Construction traffic on Orchard Close', preview: 'The HGVs are turning before 8am and it feels unsafe near the school…', time: '9:24', status: 'New', unread: true },
  { initial: 'P', tint: '#FCE7F3', ink: '#BE185D', name: 'Priya Shah', subject: 'Dust on parked cars', preview: 'Our road hasn’t been swept since the groundworks started last month.', time: 'Tue', status: 'New', unread: true, channel: 'Email' },
  { initial: 'P', tint: '#DCFCE7', ink: '#166534', name: 'Peter Hale · Residents’ Assoc.', subject: 'Re: revised working hours', preview: 'Thank you for confirming the Saturday finish time — that works for us.', time: 'Mon', status: 'Replied' },
  { initial: 'M', tint: '#FEF3C7', ink: '#B45309', name: 'Margaret H.', subject: 'Mature oaks along the footpath', preview: 'Please keep the oaks — they screen the whole close from the site.', time: 'Mon', status: 'Replied' },
  { initial: 'D', tint: '#EDE9FE', ink: '#6D28D9', name: 'D. Okonkwo', subject: 'Contractor parking', preview: 'Vans are parking across the dropped kerb at number 14 again.', time: '28 Oct', status: 'New', unread: true },
]

function Row({ p, e, at, reduced }: { p: MotionValue<number>; e: Enquiry; at: number; reduced: boolean }) {
  const op = useTransform(p, [at, at + 0.1], [0, 1])
  const x = useTransform(p, [at, at + 0.12], [18, 0])
  return (
    <motion.div style={{ display: 'flex', gap: 9, padding: 'clamp(8px, 1.3vw, 12px) clamp(6px,1vw,10px)', borderBottom: '1px solid #f1f5f4', ...(reduced ? {} : { opacity: op, x }) }}>
      <span style={{ width: 28, height: 28, borderRadius: 999, background: e.tint, color: e.ink, fontSize: 'clamp(9px,1.1vw,12px)', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>{e.initial}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 'clamp(8px, 0.98vw, 11px)', fontWeight: 700, color: '#0B2818', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.name}</span>
          {e.unread && <span style={{ width: 6, height: 6, borderRadius: 999, background: '#16A34A', flex: 'none' }} />}
          <span style={{ marginLeft: 'auto', fontSize: 'clamp(6.5px,0.8vw,9px)', color: '#94a3b8', flex: 'none' }}>{e.time}</span>
        </div>
        <div style={{ fontSize: 'clamp(7.5px, 0.92vw, 10.5px)', fontWeight: 600, color: '#334155', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 1 }}>{e.subject}</div>
        <div style={{ fontSize: 'clamp(7px, 0.85vw, 10px)', color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 1 }}>{e.preview}</div>
        <div style={{ display: 'flex', gap: 5, marginTop: 5 }}>
          <span style={{ fontSize: 'clamp(6.5px,0.78vw,9px)', fontWeight: 700, color: e.status === 'New' ? '#166534' : '#64748b', background: e.status === 'New' ? '#DCFCE7' : '#f1f5f9', borderRadius: 999, padding: '1px 7px' }}>{e.status}</span>
          {e.channel && <span style={{ fontSize: 'clamp(6.5px,0.78vw,9px)', fontWeight: 600, color: '#6D28D9', background: '#EDE9FE', borderRadius: 999, padding: '1px 7px' }}>{e.channel}</span>}
        </div>
      </div>
    </motion.div>
  )
}

export default function EnquiryInboxDemo() {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.6'] })
  const headO = useTransform(p, [0, 0.12], [0, 1])

  return (
    <DemoFrame url="platform.placemakerai.io" aspect="3 / 4" progressRef={ref}>
      <div style={{ position: 'absolute', inset: 0, background: '#fff', display: 'flex', flexDirection: 'column' }}>
        <motion.div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 'clamp(12px,2vw,18px) clamp(12px,2vw,18px) clamp(8px,1.4vw,12px)', ...(reduced ? {} : { opacity: headO }) }}>
          <span style={{ fontSize: 'clamp(11px, 1.4vw, 15px)', fontWeight: 700, color: '#0B2818' }}>Enquiries</span>
          <span style={{ fontSize: 'clamp(7px,0.85vw,10px)', fontWeight: 700, color: '#166534', background: '#DCFCE7', borderRadius: 999, padding: '1px 8px' }}>3 unread</span>
          <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, border: '1px solid #e2e8f0', borderRadius: 7, padding: '4px 8px', fontSize: 'clamp(7px,0.85vw,10px)', color: '#94a3b8' }}>
            <Search size={11} /> Search
          </span>
        </motion.div>
        <div style={{ flex: 1, overflow: 'hidden', paddingInline: 'clamp(6px,1vw,10px)' }}>
          {ENQUIRIES.map((e, i) => (
            <Row key={e.name} p={p} e={e} at={0.12 + i * 0.1} reduced={reduced} />
          ))}
        </div>
      </div>
    </DemoFrame>
  )
}
