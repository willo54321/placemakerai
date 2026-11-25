'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, useReducedMotion, type MotionValue } from 'framer-motion'
import { GripVertical, ChevronDown, Plus, X } from 'lucide-react'
import DemoFrame from './DemoFrame'

/**
 * The drag-and-drop form builder (src/app/projects/[id] forms), rebuilt as live
 * DOM: the field cards slide and fade in one by one on scroll, then Add field
 * and the actions settle. Faithful field types and the green Create form button.
 */

type Field = { q: string; type: string; required: boolean; options?: string[] }
const FIELDS: Field[] = [
  { q: 'How has construction affected you?', type: 'Radio buttons', required: true, options: ['Not at all', 'A little', 'Moderately', 'Significantly'] },
  { q: 'Which issues have you noticed?', type: 'Checkboxes', required: false, options: ['Working hours / noise', 'HGVs and deliveries', 'Mud and dust', 'Contractor parking'] },
  { q: 'How well is the site team responding?', type: 'Rating (1–5)', required: true },
  { q: 'What one change would help most?', type: 'Long text', required: false },
]

function FieldCard({ p, f, at, reduced }: { p: MotionValue<number>; f: Field; at: number; reduced: boolean }) {
  const op = useTransform(p, [at, at + 0.1], [0, 1])
  const y = useTransform(p, [at, at + 0.12], [16, 0])
  return (
    <motion.div style={{ border: '1px solid #eef2f1', borderRadius: 10, padding: 'clamp(8px, 1.3vw, 12px)', background: '#fcfdfc', ...(reduced ? {} : { opacity: op, y }) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <GripVertical size={13} style={{ color: '#cbd5e1', flex: 'none' }} />
        <div style={{ flex: 1, minWidth: 0, fontSize: 'clamp(8px, 1vw, 11.5px)', fontWeight: 600, color: '#243', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.q}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
        <span style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: '1px solid #e2e8f0', borderRadius: 7, padding: '4px 8px', fontSize: 'clamp(7.5px, 0.9vw, 10.5px)', color: '#475569', background: '#fff' }}>
          {f.type} <ChevronDown size={12} style={{ color: '#94a3b8' }} />
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'clamp(7px, 0.85vw, 10px)', color: f.required ? '#166534' : '#94a3b8', flex: 'none' }}>
          <span style={{ width: 12, height: 12, borderRadius: 3, border: `1.5px solid ${f.required ? '#16A34A' : '#cbd5e1'}`, background: f.required ? '#16A34A' : '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            {f.required && <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
          </span>
          Required
        </span>
      </div>
      {f.options && (
        <div style={{ marginTop: 7, fontSize: 'clamp(7px, 0.85vw, 10px)', color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {f.options.join(',  ')}
        </div>
      )}
    </motion.div>
  )
}

export default function FormBuilderDemo() {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start 0.95', 'center 0.6'] })
  const headO = useTransform(p, [0, 0.12], [0, 1])
  const addO = useTransform(p, [0.5, 0.62], [0, 1])
  const actO = useTransform(p, [0.58, 0.72], [0, 1])

  return (
    <DemoFrame url="platform.placemakerai.io" aspect="3 / 4" progressRef={ref}>
      <div style={{ position: 'absolute', inset: 0, background: '#fff', padding: 'clamp(12px, 2vw, 20px)', display: 'flex', flexDirection: 'column' }}>
        <motion.div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', ...(reduced ? {} : { opacity: headO }) }}>
          <div style={{ fontSize: 'clamp(11px, 1.4vw, 15px)', fontWeight: 700, color: '#0B2818' }}>Create feedback form</div>
          <X size={15} style={{ color: '#94a3b8' }} />
        </motion.div>
        <motion.div style={{ marginTop: 'clamp(8px,1.4vw,14px)', ...(reduced ? {} : { opacity: headO }) }}>
          <div style={{ fontSize: 'clamp(7.5px, 0.9vw, 10px)', fontWeight: 600, color: '#64748b', marginBottom: 4 }}>Form name</div>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '7px 9px', fontSize: 'clamp(8px, 1vw, 11px)', color: '#243' }}>Construction feedback survey — Phase 2</div>
        </motion.div>

        <div style={{ fontSize: 'clamp(7.5px, 0.9vw, 10px)', fontWeight: 600, color: '#64748b', margin: 'clamp(10px,1.6vw,16px) 0 7px' }}>Form fields</div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 'clamp(7px, 1.1vw, 10px)', minHeight: 0 }}>
          {FIELDS.map((f, i) => (
            <FieldCard key={f.q} p={p} f={f} at={0.12 + i * 0.1} reduced={reduced} />
          ))}
          <motion.div style={{ border: '1.5px dashed #d1d5db', borderRadius: 9, padding: '7px', textAlign: 'center', fontSize: 'clamp(7.5px, 0.9vw, 10.5px)', fontWeight: 600, color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, ...(reduced ? {} : { opacity: addO }) }}>
            <Plus size={13} /> Add field
          </motion.div>
        </div>

        <motion.div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 'clamp(10px,1.6vw,16px)', ...(reduced ? {} : { opacity: actO }) }}>
          <span style={{ fontSize: 'clamp(8px, 1vw, 11px)', fontWeight: 600, color: '#475569', padding: '7px 13px', border: '1px solid #e2e8f0', borderRadius: 8 }}>Cancel</span>
          <span style={{ fontSize: 'clamp(8px, 1vw, 11px)', fontWeight: 600, color: '#fff', padding: '7px 15px', background: '#16A34A', borderRadius: 8 }}>Create form</span>
        </motion.div>
      </div>
    </DemoFrame>
  )
}
