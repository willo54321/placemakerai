import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-3xl mx-auto px-4 py-12">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 mb-8"
        >
          <ArrowLeft size={16} />
          Back to Home
        </Link>

        <h1 className="text-3xl font-bold text-slate-900 mb-8">Privacy Policy</h1>

        <div className="prose prose-slate max-w-none">
          <p className="text-slate-600 mb-6">Last updated: 27 November 2026</p>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">1. Introduction</h2>
            <p className="text-slate-600 mb-4">
              Placemaker is a platform for public consultation on planning and development projects. Each consultation on this platform is run by an organisation — such as a council, developer, or their consultants — who decides what data to collect and how it is used. Placemaker provides the software they use to collect, manage and analyse it.
            </p>
            <p className="text-slate-600 mb-4">
              This means two different relationships apply, and your rights are the same in both:
            </p>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li><strong>Consultation data.</strong> The organisation running the consultation is the data controller. Placemaker acts as their processor, handling the data on their instructions. If you want your consultation data corrected or erased, you can contact either us or them, and we will work together on it.</li>
              <li><strong>Our own website and accounts.</strong> Where you contact us through placemakerai.io, or hold a dashboard account, Placemaker is the data controller.</li>
            </ul>
            <p className="text-slate-600 mb-4">
              We handle personal data in accordance with the UK General Data Protection Regulation (UK GDPR) and the Data Protection Act 2018.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">2. Data We Collect</h2>

            <h3 className="text-base font-semibold text-slate-800 mb-2">Data you submit to a consultation</h3>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li><strong>Map feedback:</strong> Comments you attach to map pins or drawn shapes, the map location you choose, and — optionally — your name</li>
              <li><strong>Form responses:</strong> Answers you submit through consultation feedback forms, which may include your name and contact details where a form asks for them</li>
              <li><strong>Enquiries:</strong> Your name, email address, and message when you submit an enquiry, plus phone number and organisation if you provide them</li>
              <li><strong>Guided tour responses:</strong> Comments you leave at a particular stop on a guided tour, handled exactly as map feedback</li>
              <li><strong>Construction issue reports:</strong> Where a project has issue reporting enabled, your name and email address (both required, so the site team can respond to you), the issue category and location, your description, and any photo you choose to attach as evidence</li>
              <li><strong>Vote de-duplication:</strong> When you vote on a map comment, we store a hashed (one-way, irreversible) identifier derived from your connection to limit duplicate votes; we do not store your IP address itself alongside your feedback</li>
            </ul>
            <p className="text-slate-600 mb-4">
              Every public submission requires your explicit consent at the point of submission, and we record when that consent was given.
            </p>

            <h3 className="text-base font-semibold text-slate-800 mb-2">Data a consultation team holds about you</h3>
            <p className="text-slate-600 mb-4">
              Consultation teams use the platform to keep a record of the people and organisations they engage with — councillors, MPs, parish councils, amenity groups, residents&apos; associations, statutory consultees and other interested parties. This data is entered by the team, or imported from public sources such as the UK Parliament Members API and published council websites, rather than submitted by you. It may include:
            </p>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li>Name, email address, telephone number, organisation and role</li>
              <li>The team&apos;s own notes, and an assessment of your likely interest in and influence over the project</li>
              <li>A log of engagement with you — meetings, calls and correspondence, including the content of emails exchanged with the project, and AI-written summaries of those emails (see section 4)</li>
            </ul>
            <p className="text-slate-600 mb-4">
              Where a project replies to email from its own Placemaker address, or copies that address into correspondence, the message content and the To and CC addresses on it are stored against the relevant enquiry and engagement record.
            </p>

            <h3 className="text-base font-semibold text-slate-800 mb-2">Mailing lists</h3>
            <p className="text-slate-600 mb-4">
              Where you opt in — by ticking a consent box on an enquiry, a feedback form, an issue report, or a project&apos;s sign-up form — we store your email address and name against that project so its team can email you updates about the consultation. We record that you consented and when. Every such email carries a one-click unsubscribe link, and unsubscribing is immediate and permanent for that project. We never add you to a mailing list without that opt-in, and we do not use these lists for anything other than updates about the project you signed up to.
            </p>

            <h3 className="text-base font-semibold text-slate-800 mb-2">Data you give us directly</h3>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li><strong>Demo and contact requests:</strong> When you complete a form on placemakerai.io we store the name, email address, organisation, project type and message you provide, so that we can reply</li>
              <li><strong>Account data:</strong> For consultation teams using the dashboard — name, email address, a securely hashed password, and a record of when you last signed in</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">3. How Your Data Is Used</h2>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li>
                <strong>Public display of map feedback:</strong> Map comments are reviewed by the consultation team before publication. Once approved, your comment is visible to anyone viewing the consultation map, attributed only by the date you submitted it. Submitter names and email addresses are never displayed publicly.
              </li>
              <li>
                <strong>Issue reports are never public:</strong> Construction issue reports, including any photo you attach, are only ever visible to the project team. They are not shown on any public map under any circumstances.
              </li>
              <li>
                <strong>Review by the consultation team:</strong> The organisation running the consultation can see your full submissions, including any contact details you provided, in order to understand and respond to public feedback.
              </li>
              <li>
                <strong>Responding to you:</strong> Where you have given an email address, the team may reply to you directly about your enquiry or issue report.
              </li>
              <li>
                <strong>Project updates:</strong> Where you have opted in, to send you email updates about that consultation.
              </li>
              <li>
                <strong>AI-assisted analysis:</strong> The text of submissions and of logged correspondence is analysed to produce sentiment summaries, common themes, engagement briefings and reports for the consultation team (see section 4).
              </li>
              <li>
                <strong>Legal compliance:</strong> Where required by planning regulations or other legal obligations.
              </li>
            </ul>
            <p className="text-slate-600 mb-4">
              We do not sell personal data, and we do not use your contact details to market unrelated products or services to you.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">4. AI-Assisted Analysis</h2>
            <p className="text-slate-600 mb-4">
              To help consultation teams understand large volumes of feedback, the text of submissions is processed by an AI service (provided by Anthropic) to generate summaries, sentiment analysis, theme identification and consultation reports. The same service is used to summarise correspondence logged against a stakeholder record, and to draft engagement briefings for the team.
            </p>
            <p className="text-slate-600 mb-4">
              This analysis is advisory only: it summarises feedback and correspondence to help a team read it, and is not used to make automated decisions about any individual. A team member can always see and correct the underlying record. Under our agreement with the provider, data sent for analysis is not used to train AI models.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">5. Legal Basis for Processing</h2>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li><strong>Consent:</strong> You give explicit consent when submitting feedback, forms, enquiries or issue reports, and a separate opt-in consent before we add you to any mailing list</li>
              <li><strong>Legitimate interests:</strong> Running consultations and analysing feedback for planning purposes; keeping a record of engagement with interested parties, which is a normal and expected part of the planning process; and replying to enquiries you send us about our own product</li>
              <li><strong>Legal obligation:</strong> Compliance with planning regulations and other laws</li>
            </ul>
            <p className="text-slate-600 mb-4">
              Where we rely on legitimate interests — in particular for the engagement records described in section 2 — you have the right to object, and we will stop unless we have compelling grounds not to.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">6. Who Can See Your Data</h2>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li>
                <strong>The public:</strong> Approved map and tour comments are publicly visible, attributed only by date. Form responses, enquiries, issue reports, mailing-list membership and engagement records are never publicly visible.
              </li>
              <li>
                <strong>The consultation team:</strong> The organisation running the consultation sees full submissions, including contact details.
              </li>
              <li>
                <strong>Consultation reports:</strong> Feedback may be quoted in consultation reports and planning submissions; contact details are removed unless you have given explicit consent.
              </li>
            </ul>
            <p className="text-slate-600 mb-4">
              We never sell personal data. We use a small number of service providers to operate the platform:
            </p>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li><strong>Supabase</strong> — database hosting, in the European Union (Frankfurt, Germany)</li>
              <li><strong>Vercel</strong> — application hosting, and file storage for uploaded images such as issue photos</li>
              <li><strong>Anthropic</strong> — AI analysis, in the United States</li>
              <li><strong>Resend</strong> — sending and receiving the platform&apos;s email</li>
              <li><strong>Upstash</strong> — short-lived request counters used to rate-limit abuse of public endpoints</li>
            </ul>
            <p className="text-slate-600 mb-4">
              Where data is processed outside the UK, transfers are protected by appropriate safeguards, including standard contractual clauses.
            </p>
            <p className="text-slate-600 mb-4">
              The interactive maps are provided by Google Maps. When you view a consultation map, your browser connects directly to Google, which processes your IP address in order to deliver the map. See Google&apos;s own privacy policy for how it handles this data.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">7. Data Retention</h2>
            <p className="text-slate-600 mb-4">
              We retain consultation data for as long as necessary for the consultation it relates to, plus any statutory retention period that applies to planning applications (typically 6 years after completion). Data is deleted when the consultation project it belongs to is deleted.
            </p>
            <p className="text-slate-600 mb-4">
              Mailing-list records are kept until you unsubscribe or the project is deleted; we keep a record that you unsubscribed so that we do not email you again. Demo and contact requests sent to us through placemakerai.io are kept for up to 24 months and then deleted.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">8. Your Rights</h2>
            <p className="text-slate-600 mb-4">Under UK GDPR, you have the following rights:</p>
            <ul className="list-disc pl-6 text-slate-600 space-y-2 mb-4">
              <li><strong>Right of Access:</strong> Request a copy of the personal data we hold about you</li>
              <li><strong>Right to Rectification:</strong> Request correction of inaccurate personal data</li>
              <li><strong>Right to Erasure:</strong> Request deletion of your personal data (subject to legal retention requirements)</li>
              <li><strong>Right to Restrict Processing:</strong> Request limitation of how we use your data</li>
              <li><strong>Right to Data Portability:</strong> Request your data in a machine-readable format</li>
              <li><strong>Right to Object:</strong> Object to processing based on legitimate interests, including the engagement records described in section 2</li>
              <li><strong>Right to Withdraw Consent:</strong> Withdraw consent at any time where processing is based on consent. You can leave a mailing list at any time using the unsubscribe link in any email we send you</li>
            </ul>
            <p className="text-slate-600 mb-4">
              To exercise any of these rights, please contact us using the details below. Where the data belongs to a consultation run by another organisation, we will pass your request to them and support them in answering it.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">9. Cookies</h2>
            <p className="text-slate-600 mb-4">
              We use only essential cookies, which are required to sign consultation teams in to the dashboard. We do not use analytics, advertising, or tracking cookies, and members of the public can view and respond to consultations without any account or non-essential cookies.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">10. Data Security</h2>
            <p className="text-slate-600 mb-4">
              We implement appropriate technical and organisational measures to protect your personal data, including encrypted data transmission (HTTPS), encrypted database storage, hashed passwords, rate limiting on public endpoints, signature verification on inbound email, audit logging of administrative actions, and role-based access controls so that consultation teams can only access their own projects.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">11. Contact Us</h2>
            <p className="text-slate-600 mb-4">
              If you have any questions about this Privacy Policy or wish to exercise your data rights, please contact us:
            </p>
            <p className="text-slate-600 mb-4">
              Email: <a href="mailto:privacy@placemakerai.io" className="text-green-600 hover:text-green-700">privacy@placemakerai.io</a>
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">12. Complaints</h2>
            <p className="text-slate-600 mb-4">
              If you are unhappy with how we have handled your personal data, you have the right to lodge a complaint with the Information Commissioner&apos;s Office (ICO):
            </p>
            <p className="text-slate-600">
              Website: <a href="https://ico.org.uk" target="_blank" rel="noopener noreferrer" className="text-green-600 hover:text-green-700">ico.org.uk</a><br />
              Telephone: 0303 123 1113
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
