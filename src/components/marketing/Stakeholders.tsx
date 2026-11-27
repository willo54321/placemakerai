import { Database, Mailbox, History, Users2, Megaphone } from 'lucide-react'
import Reveal from './Reveal'
import StakeholderMatrixDemo from './demos/StakeholderMatrixDemo'
import StakeholderRecordDemo from './demos/StakeholderRecordDemo'
import BriefMeDemo from './demos/BriefMeDemo'

const POINTS = [
  {
    icon: Database,
    t: 'A single stakeholder database',
    d: 'Record contacts, organisations, their link to the project and past engagement in one place — and map stakeholders by influence and interest.',
  },
  {
    icon: Mailbox,
    t: 'One shared record of correspondence',
    d: 'Keep emails, questions and replies together, managed through a shared inbox and recorded against each stakeholder profile.',
  },
  {
    icon: History,
    t: 'Knowledge that stays with the project',
    d: 'Projects take years and teams change. New colleagues can see previous conversations and activity, and pick up where others left off.',
  },
  {
    icon: Users2,
    t: 'Coordinate your team',
    d: 'Managers, consultants and communications teams work from the same records — checking activity before making contact to avoid duplication.',
  },
  {
    icon: Megaphone,
    t: 'Keep people informed',
    d: 'Build mailing lists and let interested stakeholders sign up for project updates.',
  },
]

export default function Stakeholders() {
  return (
    <section id="stakeholders" className="mkt-section">
      <div className="mkt-container">

        <div>
          <div className="mkt-feature">
            <div className="mkt-feature__media">
              <StakeholderMatrixDemo />
            </div>
            <Reveal delay={80}>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 22 }}>
                {POINTS.slice(0, 3).map(p => (
                  <li key={p.t} style={{ display: 'flex', gap: 14 }}>
                    <span
                      style={{
                        flex: 'none',
                        width: 42,
                        height: 42,
                        borderRadius: 12,
                        background: 'var(--tint)',
                        border: '1px solid #d7ecdd',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--green-ink)',
                      }}
                    >
                      <p.icon size={20} strokeWidth={1.9} />
                    </span>
                    <div>
                      <h3 className="mkt-h3" style={{ fontSize: '1.1rem' }}>
                        {p.t}
                      </h3>
                      <p style={{ marginTop: 5, fontSize: '0.96rem' }}>{p.d}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </div>

        <div style={{ marginTop: 'clamp(40px, 6vw, 68px)' }}>
          <div className="mkt-feature mkt-feature--flip">
            <div className="mkt-feature__media">
              <StakeholderRecordDemo />
            </div>
            <Reveal delay={80}>
              <h3 className="mkt-h3" style={{ fontSize: '1.6rem' }}>
                Every conversation, in one record
              </h3>
              <p style={{ marginTop: 16, fontSize: '1.02rem' }}>
                Emails, calls, meetings and letters log against each stakeholder automatically — CC the project
                address from your own inbox and the thread lands here, summarised. New colleagues see the whole
                history at a glance, so nothing is lost when the team changes.
              </p>
            </Reveal>
          </div>
        </div>

        <div style={{ marginTop: 'clamp(40px, 6vw, 68px)' }}>
          <div className="mkt-feature">
            <div className="mkt-feature__media">
              <BriefMeDemo />
            </div>
            <Reveal delay={80}>
              <h3 className="mkt-h3" style={{ fontSize: '1.6rem' }}>
                Briefed before every meeting
              </h3>
              <p style={{ marginTop: 16, fontSize: '1.02rem' }}>
                One click turns a stakeholder’s record into a meeting brief: what they’ve raised, what your team has
                promised and whether it happened, and what’s still waiting for a reply. Every point links back to the
                log entries it comes from, and the brief downloads as a branded PDF to take into the room.
              </p>
            </Reveal>
          </div>
        </div>

        <div
          style={{
            marginTop: 40,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 18,
          }}
        >
          {POINTS.slice(3).map((p, i) => (
            <Reveal key={p.t} className="mkt-card" delay={i * 70}>
              <p.icon size={22} style={{ color: 'var(--green)' }} strokeWidth={1.9} />
              <h3 className="mkt-h3" style={{ fontSize: '1.1rem', marginTop: 12 }}>
                {p.t}
              </h3>
              <p style={{ marginTop: 6, fontSize: '0.96rem' }}>{p.d}</p>
            </Reveal>
          ))}
          <Reveal
            className="mkt-on-forest"
            delay={140}
            style={{ borderRadius: 18, padding: 28, display: 'flex', alignItems: 'center' }}
          >
            <p style={{ color: '#fff', fontWeight: 700, fontSize: '1.22rem', lineHeight: 1.3, letterSpacing: '-0.01em' }}>
              The record stays with the project, even when the team changes.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
