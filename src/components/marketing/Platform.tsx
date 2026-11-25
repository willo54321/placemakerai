import { Users, MessagesSquare, HardHat, ArrowRight } from 'lucide-react'
import Reveal from './Reveal'
import PlatformDashboardDemo from './demos/PlatformDashboardDemo'

const PILLARS = [
  {
    n: '1',
    icon: Users,
    title: 'Manage your stakeholders',
    lead: 'Keep a shared record of the people and organisations involved in your project.',
    body: 'Store contact details, correspondence and engagement history so colleagues can see who has been involved and what has already been discussed.',
  },
  {
    n: '2',
    icon: MessagesSquare,
    title: 'Engage your communities',
    lead: 'Help people understand your proposals and have their say.',
    body: 'Offer interactive maps, surveys, guided tours and enquiry forms, with every response collected in one place.',
  },
  {
    n: '3',
    icon: HardHat,
    title: 'Manage construction communications',
    lead: 'Keep in touch with neighbours once construction starts.',
    body: 'Residents can report concerns about noise, dust, traffic and access directly to the project team for follow-up.',
  },
]

export default function Platform() {
  return (
    <section id="platform" className="mkt-section" style={{ background: '#fbfcfb', borderBlock: '1px solid var(--line)' }}>
      <div className="mkt-container">
        <Reveal>
          <p className="mkt-eyebrow">02 · The platform</p>
          <h2 className="mkt-h2" style={{ maxWidth: 720 }}>
            Three parts of the job. One platform.
          </h2>
          <p className="mkt-lead" style={{ marginTop: 22, maxWidth: 720, color: 'var(--ink-soft)' }}>
            Use PlaceMaker&nbsp;AI to manage stakeholder relationships, run consultations and handle
            communications during construction.
          </p>
        </Reveal>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 'clamp(24px, 4vw, 44px)',
            marginTop: 48,
          }}
        >
          {PILLARS.map((p, i) => (
            <Reveal key={p.n} delay={i * 80}>
              <div className="mkt-pillar__rule" />
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  marginBottom: 6,
                }}
              >
                <span className="mkt-pillar__num">{p.n}</span>
                <p.icon size={26} style={{ color: 'var(--green)' }} strokeWidth={1.8} />
              </div>
              <h3 className="mkt-h3" style={{ fontSize: '1.3rem', marginBottom: 14 }}>
                {p.title}
              </h3>
              <p style={{ color: 'var(--ink)', fontWeight: 600, marginBottom: 10 }}>{p.lead}</p>
              <p style={{ fontSize: '0.98rem' }}>{p.body}</p>
            </Reveal>
          ))}
        </div>

        <div style={{ marginTop: 48 }}>
        <Reveal className="mkt-panel" delay={60}>
          <div style={{ padding: 'clamp(26px, 4vw, 44px)' }}>
            <h3 className="mkt-h3" style={{ fontSize: '1.35rem', marginBottom: 24 }}>
              Use your existing website, or set up a project site
            </h3>
            <div
              className="mkt-feature"
              style={{ gridTemplateColumns: 'minmax(0, 0.85fr) minmax(0, 1.15fr)', alignItems: 'stretch' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="mkt-card" style={{ background: '#fff', padding: 24 }}>
                  <h4 style={{ margin: 0, fontWeight: 800, color: 'var(--forest-deep)', fontSize: '1.05rem' }}>
                    Your own website
                  </h4>
                  <p style={{ marginTop: 8, fontSize: '0.95rem' }}>
                    Embed PlaceMaker&nbsp;AI&apos;s interactive maps, surveys and forms in your project or corporate
                    website, with branding to match your organisation.
                  </p>
                </div>
                <div className="mkt-card" style={{ background: '#fff', padding: 24 }}>
                  <h4 style={{ margin: 0, fontWeight: 800, color: 'var(--forest-deep)', fontSize: '1.05rem' }}>
                    A PlaceMaker&nbsp;AI project website
                  </h4>
                  <p style={{ marginTop: 8, fontSize: '0.95rem' }}>
                    A dedicated site for consultation materials, project information and community updates.
                  </p>
                </div>
              </div>

              <figure style={{ margin: 0 }}>
                <PlatformDashboardDemo />
              </figure>
            </div>
            <p style={{ marginTop: 22, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ArrowRight size={16} style={{ color: 'var(--green)', flex: 'none' }} />
              Both options feed information into the same PlaceMaker&nbsp;AI management platform.
            </p>
          </div>
        </Reveal>
        </div>
      </div>
    </section>
  )
}
