import Reveal from './Reveal'
import ConvergeDemo from './demos/ConvergeDemo'

export default function Challenge() {
  return (
    <section id="challenge" className="mkt-section">
      <div className="mkt-container">
        <Reveal>
          <p className="mkt-eyebrow">The challenge</p>
          <h2 className="mkt-h2" style={{ maxWidth: 760 }}>
            Less chasing information. <span className="mkt-mute">More time for your stakeholders.</span>
          </h2>
          <p className="mkt-lead" style={{ marginTop: 22, maxWidth: 760, color: 'var(--ink-soft)' }}>
            Every development brings together people and organisations with different priorities — and too often
            that information sits in separate spreadsheets, inboxes and systems, or with individual team members.
          </p>
        </Reveal>

        <ConvergeDemo />
      </div>
    </section>
  )
}
