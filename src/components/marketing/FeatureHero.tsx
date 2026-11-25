import { ArrowRight } from 'lucide-react'
import type { Feature } from './features'

export default function FeatureHero({ feature: f }: { feature: Feature }) {
  return (
    <section id="top" className="mkt-on-forest mkt-forest-block">
      <div className="mkt-container" style={{ paddingTop: 'clamp(52px, 7vw, 84px)', paddingBottom: 'clamp(52px, 7vw, 84px)' }}>
        <p className="mkt-eyebrow mkt-eyebrow--plain" style={{ color: '#9ddcb0' }}>
          <f.icon size={18} strokeWidth={2} /> {f.name}
        </p>
        <h1 className="mkt-h1" style={{ maxWidth: 880, fontSize: 'clamp(2.2rem, 4.6vw, 3.4rem)' }}>
          {f.title} <span className="mkt-mute">{f.titleMute}</span>
        </h1>
        <p style={{ marginTop: 22, fontSize: '1.14rem', lineHeight: 1.55, color: '#d6e8db', maxWidth: 720 }}>{f.lead}</p>
        <div style={{ marginTop: 30 }}>
          <a href="#demo" className="mkt-btn mkt-btn-accent">
            Book a demo
            <ArrowRight />
          </a>
        </div>
      </div>
    </section>
  )
}
