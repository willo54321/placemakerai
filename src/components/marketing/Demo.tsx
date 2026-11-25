'use client'

import { useState } from 'react'
import { ArrowRight, Check, Mail, Globe } from 'lucide-react'

const PROJECT_TYPES = [
  'Public consultation',
  'Stakeholder management',
  'Construction communications',
  'Portfolio / multiple sites',
  'Not sure yet',
]

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: 11,
  border: '1px solid rgba(255,255,255,0.18)',
  background: 'rgba(255,255,255,0.06)',
  color: '#fff',
  fontSize: '0.96rem',
  fontFamily: 'inherit',
}

export default function Demo() {
  const [form, setForm] = useState({ name: '', email: '', organization: '', projectType: '', message: '' })
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setState('sending')
    setError(null)
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Something went wrong. Please try again.')
      }
      setState('sent')
    } catch (err) {
      setState('error')
      setError(err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'Something went wrong sending your message. Please try again.')
    }
  }

  return (
    <section id="demo" className="mkt-on-forest">
      <div className="mkt-container" style={{ paddingBlock: 'clamp(56px, 8vw, 92px)' }}>
        <div className="mkt-demo-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 'clamp(32px, 6vw, 72px)', alignItems: 'start' }}>
          <div>
            <p className="mkt-eyebrow" style={{ color: '#9ddcb0' }}>
              Book a demonstration
            </p>
            <h2 className="mkt-h2" style={{ color: '#fff', maxWidth: 520 }}>
              See PlaceMaker&nbsp;AI <span className="mkt-mute">in use.</span>
            </h2>
            <p style={{ marginTop: 20, color: '#d6e8db', fontSize: '1.08rem', maxWidth: 520 }}>
              Tell us about your project and we&apos;ll show you the tools most relevant to your consultation,
              construction work or wider portfolio.
            </p>

            <div style={{ marginTop: 30, display: 'grid', gap: 14 }}>
              <a href="https://placemakerai.io" style={{ display: 'flex', alignItems: 'center', gap: 12, color: '#eaf4ec', textDecoration: 'none', fontSize: '0.98rem' }}>
                <span className="mkt-tick"><Globe size={15} /></span>
                placemakerai.io
              </a>
              <a href="mailto:william.neale@secnewgate.co.uk" style={{ display: 'flex', alignItems: 'center', gap: 12, color: '#eaf4ec', textDecoration: 'none', fontSize: '0.98rem' }}>
                <span className="mkt-tick"><Mail size={15} /></span>
                william.neale@secnewgate.co.uk
              </a>
              <a href="mailto:david.scane@secnewgate.co.uk" style={{ display: 'flex', alignItems: 'center', gap: 12, color: '#eaf4ec', textDecoration: 'none', fontSize: '0.98rem' }}>
                <span className="mkt-tick"><Mail size={15} /></span>
                david.scane@secnewgate.co.uk
              </a>
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: 20,
              padding: 'clamp(24px, 3vw, 34px)',
            }}
          >
            {state === 'sent' ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '28px 8px' }}>
                <span style={{ display: 'inline-flex', width: 54, height: 54, borderRadius: 999, background: 'var(--green)', color: '#06230f', alignItems: 'center', justifyContent: 'center' }}>
                  <Check size={28} strokeWidth={3} />
                </span>
                <h3 className="mkt-h3" style={{ color: '#fff', marginTop: 18 }}>
                  Thanks — we&apos;ll be in touch.
                </h3>
                <p style={{ color: '#d6e8db', marginTop: 8 }}>
                  We&apos;ve got your details and will reach out to arrange a demonstration.
                </p>
              </div>
            ) : (
              <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }} className="mkt-demo-row">
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#c3d8c9' }}>Name</span>
                    <input required value={form.name} onChange={set('name')} placeholder="Your name" style={inputStyle} />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#c3d8c9' }}>Email</span>
                    <input required type="email" value={form.email} onChange={set('email')} placeholder="you@organisation.co.uk" style={inputStyle} />
                  </label>
                </div>
                <label style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#c3d8c9' }}>Organisation</span>
                  <input value={form.organization} onChange={set('organization')} placeholder="Your company or council" style={inputStyle} />
                </label>
                <label style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#c3d8c9' }}>What do you need?</span>
                  <select value={form.projectType} onChange={set('projectType')} style={{ ...inputStyle, appearance: 'none' }}>
                    <option value="" style={{ color: '#333' }}>Select…</option>
                    {PROJECT_TYPES.map(t => (
                      <option key={t} value={t} style={{ color: '#333' }}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#c3d8c9' }}>About your project</span>
                  <textarea value={form.message} onChange={set('message')} rows={3} placeholder="A sentence or two about your scheme and timeline." style={{ ...inputStyle, resize: 'vertical' }} />
                </label>
                {error && <p style={{ color: '#ffd2cf', fontSize: '0.88rem', margin: 0 }}>{error}</p>}
                <button type="submit" disabled={state === 'sending'} className="mkt-btn mkt-btn-accent" style={{ justifyContent: 'center', marginTop: 4, opacity: state === 'sending' ? 0.7 : 1 }}>
                  {state === 'sending' ? 'Sending…' : 'Book a demo'}
                  {state !== 'sending' && <ArrowRight />}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 820px) {
          .mkt-demo-grid { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 440px) {
          .mkt-demo-row { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </section>
  )
}
