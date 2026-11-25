import { MapPin, BellRing, Archive, ArrowRightLeft } from 'lucide-react'
import Reveal from './Reveal'
import IssuesDashboardDemo from './demos/IssuesDashboardDemo'

const POINTS = [
  { icon: MapPin, t: 'Make it easy to report a concern', d: 'Residents mark the location of an issue on a map, describe what has happened and upload photographs.' },
  { icon: BellRing, t: 'Get it to the right people', d: 'Reports go privately to the project team, and site managers are notified so they can review and follow up.' },
  { icon: Archive, t: 'Keep a record of every issue', d: 'Store construction reports alongside other project enquiries and feedback — not a separate record for each stage.' },
  { icon: ArrowRightLeft, t: 'Carry the history forward', d: 'No need to start again when construction begins — the team keeps using PlaceMaker AI, with consultation and stakeholder records to hand.' },
]

export default function Construction() {
  return (
    <section id="construction" className="mkt-section">
      <div className="mkt-container">

        <div>
          <div className="mkt-feature mkt-feature--flip">
            <div className="mkt-feature__media">
              <IssuesDashboardDemo />
            </div>
            <Reveal delay={80}>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 22 }}>
                {POINTS.map(p => (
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
      </div>
    </section>
  )
}
