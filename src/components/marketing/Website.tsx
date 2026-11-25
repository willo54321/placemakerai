import { ArrowRight } from 'lucide-react'
import Reveal from './Reveal'
import PlatformDashboardDemo from './demos/PlatformDashboardDemo'

const OPTIONS = [
  {
    t: 'Your own website',
    d: 'Embed PlaceMaker AI’s interactive maps, surveys and forms in your project or corporate website, with branding to match your organisation.',
  },
  {
    t: 'A PlaceMaker AI project website',
    d: 'A dedicated site for consultation materials, project information and community updates.',
  },
]

export default function Website() {
  return (
    <section id="website" className="mkt-section">
      <div className="mkt-container">
        <div className="mkt-feature" style={{ gridTemplateColumns: 'minmax(0, 0.85fr) minmax(0, 1.15fr)' }}>
          <Reveal>
            <p className="mkt-eyebrow">Works with your website</p>
            <h2 className="mkt-h2" style={{ fontSize: 'clamp(1.8rem, 3.2vw, 2.5rem)' }}>
              Use your existing website, <span className="mkt-mute">or set up a project site.</span>
            </h2>
            <div style={{ display: 'grid', gap: 14, marginTop: 28 }}>
              {OPTIONS.map(o => (
                <div key={o.t} className="mkt-card" style={{ padding: 22 }}>
                  <h3 className="mkt-h3" style={{ fontSize: '1.05rem' }}>
                    {o.t}
                  </h3>
                  <p style={{ marginTop: 6, fontSize: '0.95rem' }}>{o.d}</p>
                </div>
              ))}
            </div>
            <p style={{ marginTop: 20, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ArrowRight size={16} style={{ color: 'var(--green)', flex: 'none' }} />
              Both feed the same PlaceMaker&nbsp;AI management platform.
            </p>
          </Reveal>
          <div className="mkt-feature__media">
            <PlatformDashboardDemo />
          </div>
        </div>
      </div>
    </section>
  )
}
