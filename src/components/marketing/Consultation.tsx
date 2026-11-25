import { Sparkles, Check } from 'lucide-react'
import Reveal from './Reveal'
import ThemesChartDemo from './demos/ThemesChartDemo'
import FeedbackMapDemo from './demos/FeedbackMapDemo'
import FormBuilderDemo from './demos/FormBuilderDemo'
import EnquiryInboxDemo from './demos/EnquiryInboxDemo'
import GuidedTourDemo from './demos/GuidedTourDemo'

export default function Consultation() {
  return (
    <section id="consultation" className="mkt-section">
      <div className="mkt-container">

        {/* Interactive maps */}
        <div>
          <div className="mkt-feature">
            <Reveal>
              <h3 className="mkt-h3" style={{ fontSize: '1.6rem' }}>
                Interactive consultation maps
              </h3>
              <p style={{ marginTop: 16, fontSize: '1.02rem' }}>
                Residents comment directly on a map of the site or surrounding area — placing pins, drawing
                routes or highlighting particular locations. You see exactly where concerns and suggestions
                relate to each part of the scheme.
              </p>
            </Reveal>
            <div className="mkt-feature__media">
              <FeedbackMapDemo />
            </div>
          </div>
        </div>

        {/* Guided tours — flipped */}
        <div style={{ marginTop: 72 }}>
          <div className="mkt-feature mkt-feature--flip">
            <Reveal>
              <h3 className="mkt-h3" style={{ fontSize: '1.6rem' }}>
                Guided tours and project information
              </h3>
              <p style={{ marginTop: 16, fontSize: '1.02rem' }}>
                Walk people through a masterplan, explain individual features and use images or video to show
                what is proposed — so the consultation starts from a shared understanding of the scheme.
              </p>
            </Reveal>
            <Reveal className="mkt-feature__media" delay={80}>
              <GuidedTourDemo />
            </Reveal>
          </div>
        </div>

        {/* Surveys + enquiries, two-up */}
        <div
          style={{
            marginTop: 72,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: 'clamp(24px, 4vw, 40px)',
          }}
        >
          <Reveal className="mkt-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '28px 28px 4px' }}>
              <h3 className="mkt-h3" style={{ fontSize: '1.3rem' }}>
                Flexible surveys and feedback forms
              </h3>
              <p style={{ marginTop: 12, fontSize: '0.98rem' }}>
                Build tailored surveys and questionnaires without code, using a range of question types. Collect
                responses in one place and export them for analysis and reporting.
              </p>
            </div>
            <div style={{ padding: '18px 28px 28px' }}>
              <FormBuilderDemo />
            </div>
          </Reveal>

          <Reveal className="mkt-card" style={{ padding: 0, overflow: 'hidden' }} delay={80}>
            <div style={{ padding: '28px 28px 4px' }}>
              <h3 className="mkt-h3" style={{ fontSize: '1.3rem' }}>
                Questions and enquiries
              </h3>
              <p style={{ marginTop: 12, fontSize: '0.98rem' }}>
                Give residents and stakeholders a direct way to contact the project team, with every enquiry kept
                in a shared inbox so colleagues can manage replies and see the correspondence.
              </p>
            </div>
            <div style={{ padding: '18px 28px 28px' }}>
              <EnquiryInboxDemo />
            </div>
          </Reveal>
        </div>

        {/* AI analysis — highlighted band */}
        <Reveal className="mkt-on-forest" style={{ marginTop: 72, borderRadius: 24, overflow: 'hidden' }}>
          <div className="mkt-feature" style={{ padding: 'clamp(28px, 4vw, 52px)', gap: 'clamp(28px, 5vw, 56px)' }}>
            <div>
              <p className="mkt-eyebrow" style={{ color: '#9ddcb0' }}>
                <Sparkles size={15} style={{ marginRight: 2 }} /> AI-assisted analysis
              </p>
              <h3 className="mkt-h3" style={{ color: '#fff', fontSize: '1.9rem' }}>
                Understand the issues as they emerge.
              </h3>
              <p style={{ marginTop: 16, color: '#d6e8db', fontSize: '1.02rem' }}>
                PlaceMaker&nbsp;AI brings together responses from maps, surveys and enquiries to identify recurring
                themes, areas of support and opposition, and matters relevant to planning considerations.
              </p>
              <ul style={{ listStyle: 'none', margin: '22px 0 0', padding: 0, display: 'grid', gap: 12 }}>
                {[
                  'Draft themes and sentiment, ready for a consultation report or SCI.',
                  'Every finding checked against the original responses.',
                  'Your project team keeps control of the final reporting.',
                ].map(t => (
                  <li key={t} style={{ display: 'flex', gap: 12, color: '#eaf4ec', fontSize: '0.98rem' }}>
                    <span className="mkt-tick">
                      <Check size={15} strokeWidth={3} />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="mkt-feature__media">
              <ThemesChartDemo />
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
