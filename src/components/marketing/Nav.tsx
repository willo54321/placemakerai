'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { MapPin, Menu, X } from 'lucide-react'
import { FEATURES } from './features'

const LINKS = [
  ...FEATURES.map(f => ({ label: f.name, href: `/${f.slug}` })),
  { label: 'Support', href: '/#support' },
]

export default function Nav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className={`mkt-nav ${scrolled ? 'mkt-nav--scrolled' : ''}`}>
      <div className="mkt-container mkt-nav__inner">
        <Link href="/" className="mkt-logo" aria-label="PlaceMaker AI home">
          <span className="mkt-logo__pin">
            <MapPin size={17} strokeWidth={2.4} />
          </span>
          PlaceMaker&nbsp;AI
        </Link>

        <nav className="mkt-navlinks" style={{ display: 'none' }} data-desktop-nav>
          {LINKS.map(l => (
            <a key={l.href} href={l.href} className="mkt-navlink">
              {l.label}
            </a>
          ))}
        </nav>

        <div style={{ display: 'none', alignItems: 'center', gap: 12 }} data-desktop-cta>
          <a href="https://platform.placemakerai.io/login" className="mkt-navlink" style={{ fontWeight: 600 }}>
            Sign in
          </a>
          <a href="#demo" className="mkt-btn mkt-btn-primary" style={{ padding: '11px 18px' }}>
            Book a demo
          </a>
        </div>

        <button
          type="button"
          aria-label="Open menu"
          onClick={() => setOpen(o => !o)}
          data-nav-toggle
          style={{
            display: 'inline-flex',
            background: 'transparent',
            border: 'none',
            color: 'var(--forest-deep)',
            cursor: 'pointer',
            padding: 6,
          }}
        >
          {open ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {open && (
        <div
          style={{
            borderTop: '1px solid var(--line)',
            background: '#fff',
            padding: '14px 0 22px',
          }}
        >
          <div className="mkt-container" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {LINKS.map(l => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="mkt-navlink"
                style={{ padding: '12px 0', borderBottom: '1px solid var(--line)', fontSize: '1.05rem' }}
              >
                {l.label}
              </a>
            ))}
            <a href="#demo" onClick={() => setOpen(false)} className="mkt-btn mkt-btn-primary" style={{ marginTop: 14, justifyContent: 'center' }}>
              Book a demo
            </a>
          </div>
        </div>
      )}

      {/* Show desktop nav/CTA at >= 900px without a CSS file dependency on utility breakpoints. */}
      <style>{`
        @media (min-width: 900px) {
          [data-desktop-nav] { display: flex !important; }
          [data-desktop-cta] { display: flex !important; }
          [data-nav-toggle] { display: none !important; }
        }
      `}</style>
    </header>
  )
}
