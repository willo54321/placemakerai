import { Check, Minus } from 'lucide-react'
import Reveal from './Reveal'

/**
 * Feature comparison with named competitors. Every competitor cell must be
 * backed by a public source (UK CAP Code rules on comparative advertising) —
 * the evidence for each is kept in COMPARE_SOURCES.md next to this file.
 * Re-check before changing a cell, and keep AS_OF current.
 */

type Cell = 'yes' | 'partial' | 'no'
type Row = { feature: string; pm: Cell; zc: Cell; gv: Cell; note?: string }

const AS_OF = 'November 2026'

const COLS = [
  { key: 'pm', name: 'PlaceMaker AI', sub: '' },
  { key: 'zc', name: 'Zencity', sub: 'formerly Commonplace' },
  { key: 'gv', name: 'Go Vocal', sub: '' },
] as const

// Feature wording is deliberately specific: a dash means the feature as worded
// here isn't in that provider's public documentation, not that they have
// nothing nearby — the notes say what they do have.
const ROWS: Row[] = [
  { feature: 'Interactive maps — pins, lines and areas', pm: 'yes', zc: 'yes', gv: 'yes' },
  { feature: 'Surveys and feedback forms', pm: 'yes', zc: 'yes', gv: 'yes' },
  { feature: 'AI themes and sentiment, linked back to the responses', pm: 'yes', zc: 'yes', gv: 'yes' },
  { feature: 'Mailing lists and email updates', pm: 'yes', zc: 'yes', gv: 'yes' },
  {
    feature: 'Map and survey embedded in your own website',
    pm: 'yes',
    zc: 'partial',
    gv: 'no',
    note: 'Zencity’s standard model is a hosted engagement site; maps and surveys can also be embedded by iframe. Go Vocal hosts a branded platform on its own or a custom domain, with a website widget that links to it.',
  },
  {
    feature: 'Built-in guided map tours',
    pm: 'yes',
    zc: 'no',
    gv: 'no',
    note: 'Not described in either provider’s documentation; Zencity’s G-Cloud listing mentions map “stories” without detail.',
  },
  {
    feature: 'Stakeholder register with influence/interest mapping and engagement history',
    pm: 'yes',
    zc: 'partial',
    gv: 'partial',
    note: 'Both group and email their platform’s respondents or registered users; neither documents a register of stakeholders, influence/interest mapping or a per-stakeholder engagement log.',
  },
  { feature: 'Shared inbox — residents’ emails and your replies, threaded', pm: 'yes', zc: 'no', gv: 'no' },
  { feature: 'Log correspondence by copying in the project address', pm: 'yes', zc: 'no', gv: 'no' },
  {
    feature: 'Private construction issue reports with photos and resolution tracking',
    pm: 'yes',
    zc: 'partial',
    gv: 'partial',
    note: 'Zencity maps can be set up to collect construction issues and photos, without a resolution workflow. Go Vocal offers issue reporting with photos and status updates; reports are publicly visible.',
  },
  {
    feature: 'Advice from a planning and engagement consultancy',
    pm: 'yes',
    zc: 'partial',
    gv: 'partial',
    note: 'Both include engagement strategy sessions or a dedicated engagement expert with their subscriptions. PlaceMaker AI is backed by SEC Newgate’s planning, political and communications consultants.',
  },
]

function Mark({ cell, ours }: { cell: Cell; ours?: boolean }) {
  if (cell === 'yes')
    return (
      <span className={`mkt-cmp__yes ${ours ? 'mkt-cmp__yes--ours' : ''}`} aria-label="Yes">
        <Check size={15} strokeWidth={3} />
      </span>
    )
  if (cell === 'partial') return <span className="mkt-cmp__partial">Partial</span>
  return (
    <span className="mkt-cmp__no" aria-label="No">
      <Minus size={15} strokeWidth={2.4} />
    </span>
  )
}

export default function Compare() {
  if (ROWS.length === 0) return null
  const notes = ROWS.filter(r => r.note)
  return (
    <section id="compare" className="mkt-section">
      <div className="mkt-container">
        <Reveal>
          <p className="mkt-eyebrow">How we compare</p>
          <h2 className="mkt-h2" style={{ maxWidth: 940 }}>
            More than <span className="mkt-mute">a consultation platform.</span>
          </h2>
        </Reveal>

        <Reveal delay={60} style={{ marginTop: 40 }}>
          <div className="mkt-cmp__wrap">
            <table className="mkt-cmp">
              <thead>
                <tr>
                  <th scope="col" className="mkt-cmp__feature">
                    <span className="mkt-sr">Feature</span>
                  </th>
                  {COLS.map(c => (
                    <th key={c.key} scope="col" className={c.key === 'pm' ? 'mkt-cmp__ours' : undefined}>
                      {c.name}
                      {c.sub && <span className="mkt-cmp__sub">{c.sub}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map(r => (
                  <tr key={r.feature}>
                    <th scope="row" className="mkt-cmp__feature">
                      {r.feature}
                      {r.note && <sup className="mkt-cmp__ref">{notes.indexOf(r) + 1}</sup>}
                    </th>
                    {COLS.map(c => (
                      <td key={c.key} className={c.key === 'pm' ? 'mkt-cmp__ours' : undefined}>
                        <Mark cell={r[c.key]} ours={c.key === 'pm'} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mkt-cmp__notes">
            {notes.length > 0 && (
              <ol>
                {notes.map(r => (
                  <li key={r.feature}>{r.note}</li>
                ))}
              </ol>
            )}
            <p>
              Based on each provider&apos;s public website, help documentation and G-Cloud listings, {AS_OF}. A dash means we found no such feature documented.
              Products change — if anything here is out of date, tell us and we&apos;ll correct it.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
