/**
 * What the analysis models are shown.
 *
 * Kept apart from the model calls in ai.ts because all of it is plain code:
 * what the proposal is, how responses are packed into classification requests,
 * and what the summary is written from.
 *
 * The summary is the first thing a client reads, so it has to be written from
 * the same counted results the rest of the report displays — not from a
 * handful of raw responses the model then generalises from. Two things are
 * built for it:
 *
 *  - the facts: every counted figure (stance, themes, planning weight,
 *    campaigns, tested patterns) as plain statements;
 *  - the evidence: a small set of responses to cite, drawn from every theme in
 *    proportion to how often it was raised and how stance splits within it.
 */

import type {
  CampaignAnalysisResult,
  CorpusClassification,
  FeedbackItem,
  ItemAssignment,
  MaterialAnalysisResult,
  SentimentResult,
  ThemesResult,
} from './ai'

type Stance = ItemAssignment['sentiment']

/**
 * What the consultation is about. Stance is a position on the proposal, so the
 * models are told what the proposal is rather than left to infer it from the
 * responses.
 */
export interface ProjectContext {
  name: string
  description?: string | null
}

const PROPOSAL_DESCRIPTION_CHARS = 2000

/** The proposal as a prompt section; empty when nothing is known about it. */
export function describeProposal(project?: ProjectContext | null): string {
  const name = project?.name?.trim()
  if (!name) return ''

  const description = project?.description?.trim()
  return [
    'THE PROPOSAL (what respondents were consulted on):',
    `Name: ${name}`,
    description
      ? `Description: ${description.length > PROPOSAL_DESCRIPTION_CHARS ? `${description.slice(0, PROPOSAL_DESCRIPTION_CHARS).trimEnd()}…` : description}`
      : null,
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Pack responses into classification requests: a request closes at `maxItems`
 * responses or `maxChars` of text, whichever comes first. Short responses pack
 * the same as a fixed-size split; long letters get a request with fewer
 * neighbours instead of being cut short to fit.
 */
export function chunkForClassification<T extends { content: string }>(
  items: T[],
  maxItems: number,
  maxChars: number
): T[][] {
  const out: T[][] = []
  let current: T[] = []
  let chars = 0

  for (const item of items) {
    if (current.length > 0 && (current.length >= maxItems || chars + item.content.length > maxChars)) {
      out.push(current)
      current = []
      chars = 0
    }
    current.push(item)
    chars += item.content.length
  }
  if (current.length > 0) out.push(current)
  return out
}

/** One response shown to the summary model, citable as [#n]. */
export interface SummaryEvidence {
  /** The response this comes from — what a citation resolves to. */
  id: string
  type: FeedbackItem['type']
  sentiment: Stance
  /** The theme it was chosen to illustrate; null if it was filed under none. */
  theme: string | null
  text: string
}

/** Roughly how many responses the themes share between them. */
const EVIDENCE_TARGET = 40
/** Every theme raised gets at least this many, so a minor theme is still heard. */
const MIN_PER_THEME = 2
const MAX_PER_THEME = 6
/** Small corpora are topped up to this, so the model reads most or all of them. */
const MIN_EVIDENCE = 20
/** How much of a response is shown. */
const EVIDENCE_CHARS = 500
const STANCES: Stance[] = ['positive', 'negative', 'neutral']

/**
 * Evenly spaced picks across an ordered list, so a selection spans the whole
 * consultation rather than its first or last week.
 */
function spread<T>(values: T[], limit: number): T[] {
  if (values.length <= limit) return values
  const step = values.length / limit
  const out: T[] = []
  for (let i = 0; i < limit; i++) out.push(values[Math.floor(i * step)])
  return out
}

/**
 * Share `slots` between groups in proportion to their sizes (largest-remainder
 * method), so a theme that is 90% objection is illustrated mostly by objections.
 */
export function proportionalSlots(counts: number[], slots: number): number[] {
  const total = counts.reduce((sum, n) => sum + n, 0)
  if (total === 0 || slots <= 0) return counts.map(() => 0)

  const exact = counts.map(n => (n * slots) / total)
  const out = exact.map(Math.floor)
  let left = slots - out.reduce((sum, n) => sum + n, 0)

  const byRemainder = exact
    .map((value, i) => ({ i, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || counts[b.i] - counts[a.i])
  for (const { i } of byRemainder) {
    if (left <= 0) break
    // Never hand a group more slots than it has members.
    if (out[i] < counts[i]) {
      out[i]++
      left--
    }
  }
  return out
}

/**
 * The part of a response to show: all of it when short, otherwise a window
 * around `quote` (the excerpt that put the response under its theme), or the
 * opening when there is no quote.
 */
export function excerptAround(content: string, quote: string | undefined, maxChars: number): string {
  const text = content.trim()
  if (text.length <= maxChars) return text

  const at = quote ? text.indexOf(quote) : -1
  let start = 0
  if (at > 0) {
    const lead = Math.max(0, Math.floor((maxChars - quote!.length) / 2))
    start = Math.max(0, Math.min(at - lead, text.length - maxChars))
    // Begin on a word rather than mid-way through one.
    const space = text.indexOf(' ', start)
    if (start > 0 && space !== -1 && space < at) start = space + 1
  }

  const end = Math.min(text.length, start + maxChars)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}

/**
 * Choose the responses the summary may cite. Themes are taken most-raised
 * first; within a theme the picks follow its stance split and are spread across
 * the consultation's timespan. No response appears twice, and identical text
 * (template letters) appears once.
 */
export function selectSummaryEvidence(classification: CorpusClassification): SummaryEvidence[] {
  const { taxonomy, items } = classification
  const itemsById = new Map(items.map(item => [item.id, item]))
  const position = new Map(items.map((item, i) => [item.id, i]))

  // Oldest first, matching the order the responses were classified in.
  const assignments = classification.assignments
    .filter(a => itemsById.has(a.id))
    .sort((a, b) => position.get(a.id)! - position.get(b.id)!)

  const themed = taxonomy
    .map((definition, themeId) => ({
      name: definition.name,
      themeId,
      members: assignments.filter(a => a.themeIds.includes(themeId)),
    }))
    .filter(theme => theme.members.length > 0)
    .sort((a, b) => b.members.length - a.members.length)
  const mentions = themed.reduce((sum, theme) => sum + theme.members.length, 0)

  const evidence: SummaryEvidence[] = []
  const usedIds = new Set<string>()
  const usedText = new Set<string>()

  const take = (assignment: ItemAssignment, theme: string | null, quote?: string): boolean => {
    const item = itemsById.get(assignment.id)!
    const text = excerptAround(item.content, quote, EVIDENCE_CHARS)
    const key = text.toLowerCase().replace(/\s+/g, ' ')
    if (!text || usedIds.has(assignment.id) || usedText.has(key)) return false
    usedIds.add(assignment.id)
    usedText.add(key)
    evidence.push({ id: assignment.id, type: item.type, sentiment: assignment.sentiment, theme, text })
    return true
  }

  for (const theme of themed) {
    const slots = Math.min(
      theme.members.length,
      Math.max(MIN_PER_THEME, Math.min(MAX_PER_THEME, Math.round((EVIDENCE_TARGET * theme.members.length) / mentions)))
    )
    const byStance = STANCES.map(stance => theme.members.filter(a => a.sentiment === stance))
    const quotas = proportionalSlots(byStance.map(group => group.length), slots)

    byStance.forEach((group, i) => {
      if (quotas[i] === 0) return
      const quoteOf = (a: ItemAssignment) => a.themeQuotes?.[String(theme.themeId)]
      const free = group.filter(a => !usedIds.has(a.id))
      // Responses with a verified excerpt for this theme come first: the
      // excerpt is the part of the response that is actually about it.
      const quoted = free.filter(a => quoteOf(a))
      const pool = quoted.length >= quotas[i] ? quoted : [...quoted, ...free.filter(a => !quoteOf(a))]

      let taken = 0
      for (const assignment of spread(pool, quotas[i])) {
        if (take(assignment, theme.name, quoteOf(assignment))) taken++
      }
      // A pick lost to duplicate text (a template letter) is made up from the
      // rest of the pool, so a campaign cannot crowd a theme down to one voice.
      for (const assignment of pool) {
        if (taken >= quotas[i]) break
        if (take(assignment, theme.name, quoteOf(assignment))) taken++
      }
    })
  }

  // Top up from whatever is left — in a small consultation that means the
  // model reads everything, including responses filed under no theme.
  const shortfall = Math.min(MIN_EVIDENCE, assignments.length) - evidence.length
  if (shortfall > 0) {
    const rest = assignments.filter(a => !usedIds.has(a.id))
    let added = 0
    for (const assignment of [...spread(rest, shortfall), ...rest]) {
      if (added >= shortfall) break
      const themeName = taxonomy[assignment.themeIds[0]]?.name ?? null
      if (take(assignment, themeName)) added++
    }
  }

  return evidence
}

const SOURCE_LABEL: Record<FeedbackItem['type'], string> = {
  pin: 'map comment',
  form: 'survey response',
  enquiry: 'enquiry',
}

/** The evidence as numbered, labelled lines for the prompt. */
export function formatSummaryEvidence(evidence: SummaryEvidence[]): string {
  return evidence
    .map(
      (entry, i) =>
        `[#${i + 1}] ${[entry.theme ?? 'no theme', entry.sentiment, SOURCE_LABEL[entry.type]].join(' · ')}\n${entry.text}`
    )
    .join('\n---\n')
}

const pct = (n: number, total: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : '0%')
const split = (b: { positive: number; negative: number; neutral: number }) =>
  `${b.positive} positive, ${b.negative} negative, ${b.neutral} neutral`

/**
 * Every counted figure in the report, as plain statements. These are the same
 * numbers the page displays, so the summary cannot disagree with the charts
 * beneath it.
 */
export function buildSummaryFacts(input: {
  /** Responses received, including any that were not classified. */
  feedbackCount: number
  sentiment: SentimentResult
  themes: ThemesResult
  /** Classified responses filed under no theme. */
  unthemedCount: number
  material: MaterialAnalysisResult
  campaigns: CampaignAnalysisResult
  /** Cross-reference findings that survived significance testing. */
  highlights: string[]
}): string {
  const { sentiment, themes, material, campaigns, highlights } = input
  const b = sentiment.breakdown
  const classified = b.positive + b.negative + b.neutral
  const lines: string[] = []

  lines.push(
    classified === input.feedbackCount
      ? `Responses: ${classified}, all classified.`
      : `Responses: ${input.feedbackCount} received, ${classified} classified. Every figure below is out of the ${classified} classified.`
  )
  lines.push(
    `Stance: ${b.positive} positive (${pct(b.positive, classified)}), ${b.negative} negative (${pct(b.negative, classified)}), ${b.neutral} neutral (${pct(b.neutral, classified)}). Overall: ${sentiment.overall}.`
  )

  const channels = [
    ['map comments', sentiment.bySource.pins],
    ['survey responses', sentiment.bySource.forms],
    ['enquiries', sentiment.bySource.enquiries],
  ] as const
  const channelLines = channels
    .filter(([, c]) => c.positive + c.negative + c.neutral > 0)
    .map(([label, c]) => `- ${label}: ${c.positive + c.negative + c.neutral} (${split(c)})`)
  if (channelLines.length > 1) lines.push('By channel:', ...channelLines)

  if (themes.themes.length > 0) {
    lines.push(
      '',
      'Themes, most raised first (a response can raise several, so these do not add up to the total):',
      ...themes.themes.map(theme => {
        const breakdown = theme.sentimentBreakdown
        return `- ${theme.name}: ${theme.count} ${theme.count === 1 ? 'response' : 'responses'} (${pct(theme.count, classified)})${breakdown ? ` — ${split(breakdown)}` : ''}`
      })
    )
    if (input.unthemedCount > 0) lines.push(`- Raised none of these themes: ${input.unthemedCount}`)
  }

  const top = (categories: Array<{ name: string; count: number }>) =>
    categories
      .slice(0, 5)
      .map(c => `${c.name} (${c.count})`)
      .join(', ')
  if (material.categories.material.length > 0 || material.categories.nonMaterial.length > 0) {
    lines.push('', 'Planning considerations (how many responses raised each — a count, not a judgement of weight):')
    if (material.categories.material.length > 0) {
      lines.push(`- Material considerations (a planning authority can take these into account): ${top(material.categories.material)}`)
    }
    if (material.categories.nonMaterial.length > 0) {
      lines.push(`- Non-material matters (it cannot): ${top(material.categories.nonMaterial)}`)
    }
  }

  lines.push('')
  if (campaigns.campaigns.length > 0) {
    lines.push(
      `Organised responses: ${campaigns.templatedCount} of the ${campaigns.totalAnalyzed} responses received are copies or reworded variants of a shared template.`,
      ...campaigns.campaigns.map(
        c =>
          `- "${c.label}": ${c.count} responses, stance ${c.stance}${c.templateSummary ? ` — ${c.templateSummary}` : ''}`
      )
    )
  } else {
    lines.push('Organised responses: no template letters or copied responses were detected.')
  }

  if (highlights.length > 0) {
    lines.push(
      '',
      'Verified patterns (already significance-tested — treat these as established and do not restate them as uncertain):',
      ...highlights.map(h => `- ${h}`)
    )
  }

  return lines.join('\n')
}
