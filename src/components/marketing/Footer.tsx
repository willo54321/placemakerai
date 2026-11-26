import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { FEATURES } from './features'

const COLS = [
  {
    title: 'Platform',
    links: [
      ...FEATURES.map(f => ({ label: f.name, href: `/${f.slug}` })),
      { label: 'Works with your website', href: '/#website' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'Support levels', href: '/#support' },
      { label: 'Book a demo', href: '#demo' },
      { label: 'Sign in', href: 'https://platform.placemakerai.io/login' },
    ],
  },
]

export default function Footer() {
  const year = 2026
  return (
    <footer style={{ background: 'var(--forest-deep)', color: '#fff' }}>
      <div className="mkt-container" style={{ paddingBlock: 'clamp(44px, 6vw, 68px)' }}>
        <div className="mkt-foot-grid" style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 'clamp(28px, 5vw, 56px)' }}>
          <div>
            <Link href="/" className="mkt-logo" style={{ color: '#fff' }}>
              <span className="mkt-logo__pin">
                <MapPin size={17} strokeWidth={2.4} />
              </span>
              PlaceMaker&nbsp;AI
            </Link>
            <p style={{ marginTop: 16, color: '#a9c7b6', fontSize: '0.95rem', maxWidth: 320 }}>
              Stakeholder management, public consultation and construction communications for development
              projects — in one platform.
            </p>
            <p style={{ marginTop: 18, color: '#7fa08c', fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 10 }}>
              A product of
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/marketing/sec-newgate-white.svg" alt="SEC Newgate UK" width={96} height={38} loading="lazy" style={{ display: 'block', height: 38, width: 'auto' }} />
            </p>
          </div>

          {COLS.map(col => (
            <div key={col.title}>
              <h3 style={{ color: '#fff', fontSize: '0.82rem', letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 700, margin: '0 0 16px' }}>
                {col.title}
              </h3>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 11 }}>
                {col.links.map(l => (
                  <li key={l.label}>
                    <a href={l.href} style={{ color: '#a9c7b6', textDecoration: 'none', fontSize: '0.95rem' }}>
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div
          style={{
            marginTop: 40,
            paddingTop: 22,
            borderTop: '1px solid rgba(255,255,255,0.1)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 14,
            justifyContent: 'space-between',
            alignItems: 'center',
            color: '#7fa08c',
            fontSize: '0.86rem',
          }}
        >
          <span>© {year} SEC Newgate UK. PlaceMaker&nbsp;AI.</span>
          <div style={{ display: 'flex', gap: 22 }}>
            <a href="/privacy" style={{ color: '#a9c7b6', textDecoration: 'none' }}>
              Privacy
            </a>
            <a href="https://placemakerai.io" style={{ color: '#a9c7b6', textDecoration: 'none' }}>
              placemakerai.io
            </a>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 680px) {
          .mkt-foot-grid { grid-template-columns: 1fr 1fr !important; }
          .mkt-foot-grid > :first-child { grid-column: 1 / -1; }
        }
      `}</style>
    </footer>
  )
}
