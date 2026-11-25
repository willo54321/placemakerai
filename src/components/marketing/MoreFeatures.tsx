import { ArrowRight } from 'lucide-react'
import Reveal from './Reveal'
import { FEATURES, type Feature } from './features'

// Links to the other two parts of the platform, at the foot of a feature page.
export default function MoreFeatures({ current }: { current: Feature['slug'] }) {
  return (
    <section className="mkt-section">
      <div className="mkt-container">
        <Reveal>
          <p className="mkt-eyebrow">Also in PlaceMaker AI</p>
        </Reveal>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
          {FEATURES.filter(f => f.slug !== current).map((f, i) => (
            <Reveal key={f.slug} delay={i * 70}>
              <a href={`/${f.slug}`} className="mkt-card mkt-linkcard">
                <f.icon size={24} style={{ color: 'var(--green)' }} strokeWidth={1.9} />
                <h3 className="mkt-h3" style={{ fontSize: '1.25rem', marginTop: 14, lineHeight: 1.2 }}>
                  {f.title} <span className="mkt-mute">{f.titleMute}</span>
                </h3>
                <span className="mkt-textlink" style={{ marginTop: 16 }}>
                  {f.cta} <ArrowRight size={17} />
                </span>
              </a>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
