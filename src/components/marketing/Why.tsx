import { Building2, ShieldCheck, Globe, LifeBuoy } from 'lucide-react'
import Reveal from './Reveal'

const REASONS = [
  { icon: Building2, t: 'Designed for development projects', d: 'Consultation maps, stakeholder records and construction reporting reflect the work teams do at each stage of a development.' },
  { icon: ShieldCheck, t: 'AI analysis you can check', d: 'Identify recurring themes in consultation responses, then review the findings against the responses before using them in reports.' },
  { icon: Globe, t: 'Works with your website', d: 'Embed PlaceMaker AI tools in an existing site, set up a dedicated project website, or use the platform across several developments.' },
  { icon: LifeBuoy, t: 'Supported by SEC Newgate', d: 'Planning, political engagement and communications specialists can help run consultations and advise on stakeholder relationships and emerging issues.' },
]

const CLIENTS = [
  { name: 'Vistry Homes', logo: '/logos/vistry-logo-dark.svg' },
  { name: 'GLP', logo: '/logos/glp-logo-green.svg' },
  { name: 'Brockwell Energy', logo: '/logos/brockwell-energy-logo.svg' },
  { name: 'Church of England', logo: '/logos/church-of-england-logo.svg' },
  { name: 'Royal Mail', logo: '/logos/royal-mail.png' },
]

export default function Why() {
  return (
    <section id="why" className="mkt-section">
      <div className="mkt-container">
        <Reveal>
          <p className="mkt-eyebrow">07 · Why PlaceMaker AI</p>
          <h2 className="mkt-h2" style={{ maxWidth: 720 }}>
            Built around real development challenges.
          </h2>
          <p className="mkt-lead" style={{ marginTop: 22, maxWidth: 820, color: 'var(--ink-soft)' }}>
            SEC Newgate UK built PlaceMaker&nbsp;AI from years of helping developers, housebuilders and other
            organisations with planning, stakeholder engagement and community communications. Collecting comments
            is only part of the task — teams also need to build relationships, understand concerns and be clear
            about what people can expect.
          </p>
        </Reveal>

        <div
          style={{
            marginTop: 48,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: 20,
          }}
        >
          {REASONS.map((r, i) => (
            <Reveal key={r.t} className="mkt-card" delay={i * 70}>
              <span
                style={{
                  display: 'inline-flex',
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: 'var(--tint)',
                  border: '1px solid #d7ecdd',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--green-ink)',
                }}
              >
                <r.icon size={21} strokeWidth={1.9} />
              </span>
              <h3 className="mkt-h3" style={{ fontSize: '1.14rem', marginTop: 16 }}>
                {r.t}
              </h3>
              <p style={{ marginTop: 8, fontSize: '0.96rem' }}>{r.d}</p>
            </Reveal>
          ))}
        </div>

        <Reveal style={{ marginTop: 56 }}>
          <p style={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
            Used by teams at
          </p>
          <div
            style={{
              marginTop: 22,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 'clamp(28px, 6vw, 64px)',
            }}
          >
            {CLIENTS.map(c => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={c.name}
                src={c.logo}
                alt={c.name}
                height={34}
                style={{ height: 34, width: 'auto', opacity: 0.72, filter: 'grayscale(1)' }}
                loading="lazy"
              />
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
