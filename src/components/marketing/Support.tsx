import Reveal from './Reveal'

const LEVELS = [
  {
    level: 'Level 1',
    name: 'PlaceMaker AI Site',
    lead: 'A website for your development.',
    d: 'A branded project website with consultation information, interactive maps, surveys and enquiry forms.',
  },
  {
    level: 'Level 2',
    name: 'PlaceMaker AI Managed',
    lead: 'Digital tools with support from an engagement team.',
    d: 'The full toolkit with active stakeholder and feedback management, AI-assisted analysis, reporting and consultancy support.',
  },
  {
    level: 'Level 3',
    name: 'PlaceMaker AI Strategic',
    lead: 'A clearer view of your portfolio, with strategic advice.',
    d: 'Stakeholder records, feedback and emerging issues across every site, with SEC Newgate consultants advising on reputational risk and how to respond.',
    featured: true,
  },
]

export default function Support() {
  return (
    <section id="support" className="mkt-section">
      <div className="mkt-container">
        <Reveal>
          <p className="mkt-eyebrow">Support</p>
          <h2 className="mkt-h2" style={{ maxWidth: 720 }}>
            Choose the support <span className="mkt-mute">your project needs.</span>
          </h2>
          <p className="mkt-lead" style={{ marginTop: 22, maxWidth: 780, color: 'var(--ink-soft)' }}>
            Built by SEC Newgate UK from years of planning, stakeholder engagement and community communications
            work — for a single development or across a portfolio.
          </p>
        </Reveal>

        <div
          style={{
            marginTop: 44,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 'clamp(16px, 2.4vw, 24px)',
          }}
        >
          {LEVELS.map((l, i) => (
            <Reveal
              key={l.level}
              delay={i * 70}
              className={l.featured ? 'mkt-on-forest' : 'mkt-card'}
              style={{ padding: 'clamp(24px, 3vw, 32px)', borderRadius: 18, ...(l.featured ? {} : { background: '#fff' }) }}
            >
              <p style={{ color: l.featured ? '#9ddcb0' : 'var(--green-ink)', fontWeight: 600, fontSize: '0.92rem' }}>{l.level}</p>
              <h3 className="mkt-h3" style={{ fontSize: '1.35rem', marginTop: 6 }}>
                {l.name}
              </h3>
              <p style={{ color: l.featured ? '#eaf4ec' : 'var(--ink)', fontWeight: 600, marginTop: 12 }}>{l.lead}</p>
              <p style={{ marginTop: 8, fontSize: '0.96rem' }}>{l.d}</p>
            </Reveal>
          ))}
        </div>

      </div>
    </section>
  )
}
