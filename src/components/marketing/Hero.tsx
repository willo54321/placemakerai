import { ArrowRight } from 'lucide-react'
import FeedbackMapDemo from './demos/FeedbackMapDemo'
import InteractiveDots from '../testpage/InteractiveDots'

export default function Hero() {
  return (
    <section id="top" className="mkt-hero">
      {/* Forest backdrop with the platform's interactive dot grid; it ends on a
          straight edge part-way down the product frame. */}
      <div className="mkt-hero__bg" aria-hidden>
        <InteractiveDots
          background="transparent"
          baseColor="rgba(255, 255, 255, 0.13)"
          near={{ r: 255, g: 255, b: 255 }}
          far={{ r: 150, g: 214, b: 170 }}
        />
      </div>
      <div
        className="mkt-container mkt-on-forest mkt-on-forest--clear"
        style={{ position: 'relative', paddingTop: 'clamp(48px, 6vw, 80px)', paddingBottom: 'clamp(32px, 3.5vw, 48px)' }}
      >
        <p className="mkt-eyebrow mkt-eyebrow--plain" style={{ color: '#9ddcb0', marginBottom: 22, display: 'flex', alignItems: 'center', gap: 12 }}>
          A product of
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marketing/sec-newgate-white.svg" alt="SEC Newgate" width={111} height={44} style={{ display: 'block', height: 44, width: 'auto' }} />
        </p>
        <h1 className="mkt-h1" style={{ maxWidth: 1100, fontSize: 'clamp(2.4rem, 4.6vw, 3.6rem)' }}>
          Stakeholder management, public consultation and construction communications{' '}
          <span className="mkt-mute">in one platform.</span>
        </h1>
        <p style={{ marginTop: 24, fontSize: '1.14rem', lineHeight: 1.55, color: '#d6e8db', maxWidth: 640 }}>
          Successful development depends on building relationships, understanding local concerns and managing
          issues throughout the life of a project. PlaceMaker&nbsp;AI brings these together — from initial
          consultation, through construction and beyond.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 32 }}>
          <a href="#demo" className="mkt-btn mkt-btn-accent">
            Book a demo
            <ArrowRight />
          </a>
          <a href="#platform" className="mkt-btn mkt-btn-ghost-on-forest">
            See it in use
          </a>
        </div>
      </div>

      <figure className="mkt-container" style={{ position: 'relative', margin: '0 auto' }}>
        <FeedbackMapDemo trigger="hero" />
      </figure>
    </section>
  )
}
