import { describe, it, expect } from 'vitest'
import {
  buildSummaryFacts,
  chunkForClassification,
  describeProposal,
  excerptAround,
  formatSummaryEvidence,
  proportionalSlots,
  selectSummaryEvidence,
} from './analysis-input'
import type { CorpusClassification, FeedbackItem, ItemAssignment } from './ai'

describe('describeProposal', () => {
  it('is empty when nothing is known', () => {
    expect(describeProposal(null)).toBe('')
    expect(describeProposal({ name: '  ' })).toBe('')
  })

  it('gives the name alone when there is no description', () => {
    const text = describeProposal({ name: 'Mill Lane', description: null })
    expect(text).toContain('Name: Mill Lane')
    expect(text).not.toContain('Description')
  })

  it('includes the description, clipped when very long', () => {
    expect(describeProposal({ name: 'Mill Lane', description: '220 homes north of Mill Lane' })).toContain(
      'Description: 220 homes north of Mill Lane'
    )
    const long = describeProposal({ name: 'Mill Lane', description: 'x'.repeat(5000) })
    expect(long.length).toBeLessThan(2200)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('chunkForClassification', () => {
  const item = (chars: number) => ({ content: 'a'.repeat(chars) })

  it('packs short responses exactly like a fixed-size split', () => {
    const chunks = chunkForClassification(Array.from({ length: 250 }, () => item(200)), 100, 100_000)
    expect(chunks.map(c => c.length)).toEqual([100, 100, 50])
  })

  it('closes a request early when long responses fill the text budget', () => {
    const chunks = chunkForClassification(Array.from({ length: 30 }, () => item(8000)), 100, 100_000)
    expect(chunks.map(c => c.length)).toEqual([12, 12, 6])
  })

  it('keeps every response, in order, including one larger than the budget', () => {
    const items = [item(50), item(500), item(50), item(50)].map((it, id) => ({ ...it, id }))
    const chunks = chunkForClassification(items, 100, 120)
    expect(chunks.flat().map(i => i.id)).toEqual([0, 1, 2, 3])
    expect(chunks.map(c => c.length)).toEqual([1, 1, 2])
  })

  it('returns nothing for nothing', () => {
    expect(chunkForClassification([], 100, 1000)).toEqual([])
  })
})

describe('proportionalSlots', () => {
  it('follows the split', () => {
    expect(proportionalSlots([5, 190, 5], 5)).toEqual([0, 5, 0])
    expect(proportionalSlots([60, 40, 0], 3)).toEqual([2, 1, 0])
    expect(proportionalSlots([50, 50, 0], 4)).toEqual([2, 2, 0])
  })

  it('never gives a group more slots than it has members', () => {
    const slots = proportionalSlots([1, 1, 0], 2)
    expect(slots).toEqual([1, 1, 0])
    expect(proportionalSlots([0, 0, 0], 3)).toEqual([0, 0, 0])
  })
})

describe('excerptAround', () => {
  it('returns short text whole', () => {
    expect(excerptAround('  Too much traffic.  ', undefined, 500)).toBe('Too much traffic.')
  })

  it('takes the opening when there is no quote', () => {
    const text = 'word '.repeat(400)
    const out = excerptAround(text, undefined, 100)
    expect(out.startsWith('word')).toBe(true)
    expect(out.endsWith('…')).toBe(true)
    expect(out.length).toBeLessThanOrEqual(101)
  })

  it('windows around a quote that sits deep in a long response', () => {
    const quote = 'the junction at Mill Lane cannot take more cars'
    const text = `${'opening remarks '.repeat(100)}${quote}${' closing remarks'.repeat(100)}`
    const out = excerptAround(text, quote, 300)
    expect(out).toContain(quote)
    expect(out.startsWith('…')).toBe(true)
    expect(out.endsWith('…')).toBe(true)
    expect(out.length).toBeLessThanOrEqual(302)
  })
})

function corpus(
  rows: Array<{
    id: string
    content?: string
    sentiment?: ItemAssignment['sentiment']
    themeIds?: number[]
    quotes?: Record<string, string>
    type?: FeedbackItem['type']
  }>,
  themeNames = ['Traffic', 'Design']
): CorpusClassification {
  const items: FeedbackItem[] = rows.map((row, i) => ({
    id: row.id,
    type: row.type ?? 'form',
    content: row.content ?? `Response ${row.id} says something distinct`,
    createdAt: new Date(2026, 0, 1 + i),
  }))
  const assignments: ItemAssignment[] = rows.map(row => ({
    id: row.id,
    sentiment: row.sentiment ?? 'negative',
    confidence: 0.9,
    themeIds: row.themeIds ?? [],
    ...(row.quotes ? { themeQuotes: row.quotes } : {}),
    material: 'material',
    materialCategories: [],
    nonMaterialCategories: [],
  }))
  return {
    taxonomy: themeNames.map(name => ({ name, description: '', keywords: [] })),
    assignments,
    items,
    coverage: { total: rows.length, analyzed: rows.length, complete: true },
  }
}

describe('selectSummaryEvidence', () => {
  it('shows a small consultation in full, unthemed responses included', () => {
    const evidence = selectSummaryEvidence(
      corpus([
        { id: 'a', themeIds: [0] },
        { id: 'b', themeIds: [1], sentiment: 'positive' },
        { id: 'c', themeIds: [] },
      ])
    )
    expect(evidence.map(e => e.id).sort()).toEqual(['a', 'b', 'c'])
    expect(evidence.find(e => e.id === 'c')?.theme).toBeNull()
    expect(evidence.find(e => e.id === 'b')).toMatchObject({ theme: 'Design', sentiment: 'positive' })
  })

  it('draws on every theme and every source, not just the newest map comments', () => {
    // 300 map comments on traffic, then 30 survey responses on design — the
    // old "first 20 items" sample would have been map comments only.
    const rows = [
      ...Array.from({ length: 300 }, (_, i) => ({ id: `pin${i}`, themeIds: [0], type: 'pin' as const })),
      ...Array.from({ length: 30 }, (_, i) => ({
        id: `form${i}`,
        themeIds: [1],
        type: 'form' as const,
        sentiment: 'positive' as const,
      })),
    ]
    const evidence = selectSummaryEvidence(corpus(rows))
    const themes = new Set(evidence.map(e => e.theme))
    expect(themes).toEqual(new Set(['Traffic', 'Design']))
    expect(evidence.filter(e => e.theme === 'Design').length).toBeGreaterThanOrEqual(2)
    expect(evidence.some(e => e.type === 'form')).toBe(true)
    expect(evidence.length).toBeLessThanOrEqual(40)
  })

  it('spreads picks across the consultation rather than taking the first few', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ id: `r${String(i).padStart(3, '0')}`, themeIds: [0] }))
    const picked = selectSummaryEvidence(corpus(rows, ['Traffic'])).map(e => Number(e.id.slice(1)))
    expect(Math.max(...picked)).toBeGreaterThan(60)
    expect(Math.min(...picked)).toBeLessThan(20)
  })

  it('follows the stance split within a theme', () => {
    const rows = [
      ...Array.from({ length: 95 }, (_, i) => ({ id: `n${i}`, themeIds: [0], sentiment: 'negative' as const })),
      ...Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, themeIds: [0], sentiment: 'positive' as const })),
    ]
    const evidence = selectSummaryEvidence(corpus(rows, ['Traffic'])).filter(e => e.theme === 'Traffic')
    const negative = evidence.filter(e => e.sentiment === 'negative').length
    expect(negative / evidence.length).toBeGreaterThan(0.8)
  })

  it('never repeats a response or a template letter', () => {
    const template = 'I object to this development because the roads cannot cope with it.'
    const rows = [
      ...Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, content: template, themeIds: [0, 1] })),
      { id: 'own', content: 'My own view is that the design is too tall for the street.', themeIds: [0, 1] },
    ]
    const evidence = selectSummaryEvidence(corpus(rows))
    expect(new Set(evidence.map(e => e.id)).size).toBe(evidence.length)
    expect(evidence.filter(e => e.text === template)).toHaveLength(1)
    expect(evidence.some(e => e.id === 'own')).toBe(true)
  })

  it('shows the part of a long response that put it under the theme', () => {
    const quote = 'the junction at Mill Lane cannot take more cars'
    const content = `${'Some opening remarks about myself. '.repeat(60)}${quote}. ${'More text. '.repeat(60)}`
    const evidence = selectSummaryEvidence(
      corpus([{ id: 'long', content, themeIds: [0], quotes: { '0': quote } }], ['Traffic'])
    )
    expect(evidence[0].text).toContain(quote)
    expect(evidence[0].text.length).toBeLessThan(520)
  })

  it('numbers the evidence in the order citations resolve against', () => {
    const evidence = selectSummaryEvidence(corpus([{ id: 'a', themeIds: [0] }, { id: 'b', themeIds: [1] }]))
    const lines = formatSummaryEvidence(evidence).split('\n---\n')
    expect(lines).toHaveLength(evidence.length)
    lines.forEach((line, i) => expect(line.startsWith(`[#${i + 1}] ${evidence[i].theme}`)).toBe(true))
  })
})

describe('buildSummaryFacts', () => {
  const base = {
    feedbackCount: 200,
    sentiment: {
      overall: 'negative' as const,
      score: -0.6,
      breakdown: { positive: 30, negative: 150, neutral: 20 },
      bySource: {
        pins: { positive: 10, negative: 100, neutral: 10 },
        forms: { positive: 20, negative: 50, neutral: 10 },
        enquiries: { positive: 0, negative: 0, neutral: 0 },
      },
      items: [],
    },
    themes: {
      totalFeedback: 200,
      themes: [
        {
          name: 'Traffic',
          count: 120,
          sentiment: 'negative' as const,
          keywords: [],
          sampleQuotes: [],
          sentimentBreakdown: { positive: 5, negative: 110, neutral: 5 },
        },
      ],
    },
    unthemedCount: 12,
    material: {
      summary: { material: 150, nonMaterial: 20, mixed: 30 },
      categories: {
        material: [{ name: 'Traffic/highways impact', count: 110, examples: [] }],
        nonMaterial: [{ name: 'Property values', count: 25, examples: [] }],
      },
      items: [],
    },
    campaigns: { totalAnalyzed: 200, templatedCount: 0, uniqueCount: 200, campaigns: [] },
    highlights: [],
  }

  it('states the counted figures', () => {
    const facts = buildSummaryFacts(base)
    expect(facts).toContain('Responses: 200, all classified.')
    expect(facts).toContain('30 positive (15%), 150 negative (75%), 20 neutral (10%)')
    expect(facts).toContain('- Traffic: 120 responses (60%) — 5 positive, 110 negative, 5 neutral')
    expect(facts).toContain('- Raised none of these themes: 12')
    expect(facts).toContain('Traffic/highways impact (110)')
    expect(facts).toContain('Property values (25)')
    expect(facts).toContain('- map comments: 120')
    expect(facts).not.toContain('enquiries:')
    expect(facts).toContain('no template letters or copied responses were detected')
  })

  it('words a theme raised once in the singular', () => {
    const facts = buildSummaryFacts({
      ...base,
      themes: { ...base.themes, themes: [{ ...base.themes.themes[0], name: 'Noise', count: 1 }] },
    })
    expect(facts).toContain('- Noise: 1 response (1%)')
  })

  it('says so when some responses were not classified', () => {
    const facts = buildSummaryFacts({ ...base, feedbackCount: 230 })
    expect(facts).toContain('230 received, 200 classified')
  })

  it('reports campaigns and verified patterns', () => {
    const facts = buildSummaryFacts({
      ...base,
      campaigns: {
        totalAnalyzed: 200,
        templatedCount: 60,
        uniqueCount: 140,
        campaigns: [
          {
            label: 'Save the Meadow letter',
            count: 60,
            stance: 'oppose',
            templateSummary: 'Objects to building on the meadow.',
            personalAdditions: '',
            exact: true,
            sampleQuote: '',
            memberIds: [],
          },
        ],
      },
      highlights: ['"Traffic" appears in 80% of responses in map pins.'],
    })
    expect(facts).toContain('60 of the 200 responses received are copies or reworded variants')
    expect(facts).toContain('"Save the Meadow letter": 60 responses, stance oppose — Objects to building on the meadow.')
    expect(facts).toContain('- "Traffic" appears in 80% of responses in map pins.')
  })
})
