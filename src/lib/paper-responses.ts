// Paper feedback forms: the rules for turning what was read off scanned pages
// into responses. A page reading says which of the form's questions are on the
// page and what the person answered; these helpers group pages into forms and
// produce the same answer map the public form page saves, so a hard copy
// charts, filters and exports exactly like an online response. Pure — the
// reading itself is in response-reader.ts, and the team reviews every form
// before anything is saved.

import { answerFields, fieldKey, specifyKey, type FormFieldDef } from './form-fields'

/** One answer the form collects, numbered as the reader is told about it. */
export interface PaperQuestion {
  /** 1-based position among the form's answers. */
  number: number
  /** The key the answer is stored under in a response. */
  key: string
  type: string
  label: string
  options: string[]
  /** A "please specify" box: the option it belongs to, and that question's number. */
  detailOf?: { question: number; option: string }
}

export interface ReadAnswer {
  question: number
  /** Options the person marked, as printed on the form. */
  selected: string[]
  /** What the person wrote. */
  text: string | null
  /** The reading may be wrong: unclear handwriting or an ambiguous mark. */
  unsure: boolean
}

export interface PageReading {
  /** A page of this form, an empty page, or something else entirely. */
  kind: 'form' | 'blank' | 'other'
  /** The form's first page. */
  startsForm: boolean
  /** Every question printed on the page, answered or not. */
  questions: number[]
  answers: ReadAnswer[]
}

/** One paper form, ready for review. */
export interface PaperDraft {
  /** Positions of its pages in the scanned stack, in order. */
  pages: number[]
  data: Record<string, unknown>
  /** Answer keys to check against the paper. */
  unsure: string[]
}

export interface LeftOutPage {
  page: number
  /** `empty`: a page of the form nobody filled in. `unread`: the reading failed. */
  reason: 'blank' | 'other' | 'empty' | 'unread'
}

const CHOICE = new Set(['select', 'radio', 'checkbox'])

export function paperQuestions(fields: FormFieldDef[]): PaperQuestion[] {
  const details = new Map<string, { parent: string; option: string }>()
  for (const field of fields ?? []) {
    for (const option of field.specify ?? []) details.set(specifyKey(field, option), { parent: fieldKey(field), option })
  }
  const questions: PaperQuestion[] = answerFields(fields ?? []).map((field, i) => ({
    number: i + 1,
    key: fieldKey(field),
    type: field.type,
    label: field.label,
    options: field.options ?? [],
  }))
  for (const question of questions) {
    const detail = details.get(question.key)
    const parent = detail && questions.find(q => q.key === detail.parent)
    if (detail && parent) question.detailOf = { question: parent.number, option: detail.option }
  }
  return questions
}

/** A reading as the model returned it, kept to this form's questions. */
export function cleanReading(questions: PaperQuestion[], raw: unknown): PageReading {
  const r = (raw ?? {}) as Partial<PageReading>
  const kind = r.kind === 'blank' || r.kind === 'other' ? r.kind : 'form'
  if (kind !== 'form') return { kind, startsForm: false, questions: [], answers: [] }
  const known = new Set(questions.map(q => q.number))
  const printed = Array.isArray(r.questions) ? r.questions.filter(n => known.has(n)) : []
  const answers = (Array.isArray(r.answers) ? r.answers : [])
    .filter(a => a && known.has(a.question))
    .map(a => ({
      question: a.question,
      selected: Array.isArray(a.selected) ? a.selected.filter(s => typeof s === 'string') : [],
      text: typeof a.text === 'string' ? a.text : null,
      unsure: a.unsure === true,
    }))
  return { kind, startsForm: r.startsForm === true, questions: Array.from(new Set(printed)).sort((a, b) => a - b), answers }
}

// Case, spacing and typographic quotes/dashes aside, an option must match as
// printed: "< 5 years" and "> 5 years" differ only by punctuation.
const plain = (s: string) =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()

/** The form's own options among those read, in the form's order, and whether any read option matched none. */
function matchOptions(options: string[], read: string[]): { matched: string[]; stray: boolean } {
  const wanted = new Set(read.map(plain).filter(Boolean))
  const matched = options.filter(o => wanted.has(plain(o)))
  return { matched, stray: wanted.size > new Set(matched.map(plain)).size }
}

/**
 * What a read answer is stored as. No value comes back when the person's
 * answer cannot be settled from the reading — two boxes ticked on a
 * choose-one question, a number that isn't one, a doubtful mailing-list
 * tick — and the question is flagged for the reviewer instead.
 */
export function answerValue(question: PaperQuestion, answer: ReadAnswer): { value?: unknown; unsure: boolean } {
  const text = (answer.text ?? '').trim()
  if (question.type === 'subscribe') {
    const ticked = answer.selected.length > 0 || /^(yes|y|true|ticked|x|✓|✔)$/i.test(text)
    if (!ticked) return { unsure: answer.unsure }
    return answer.unsure ? { unsure: true } : { value: true, unsure: false }
  }
  if (question.type === 'rating') {
    const n = Number((text || answer.selected[0] || '').replace(/[^0-9.]/g, ''))
    if (!Number.isInteger(n) || n < 1 || n > 5) return { unsure: true }
    return { value: n, unsure: answer.unsure }
  }
  if (CHOICE.has(question.type) && question.options.length > 0) {
    const { matched, stray } = matchOptions(question.options, answer.selected.length ? answer.selected : text ? [text] : [])
    if (question.type === 'checkbox') {
      return matched.length ? { value: matched, unsure: answer.unsure || stray } : { unsure: answer.unsure || stray }
    }
    return matched.length === 1 ? { value: matched[0], unsure: answer.unsure || stray } : { unsure: answer.unsure || stray || matched.length > 1 }
  }
  if (question.type === 'number') {
    const digits = text.replace(/[\s,]/g, '')
    if (!digits) return { unsure: answer.unsure }
    return Number.isFinite(Number(digits)) ? { value: digits, unsure: answer.unsure } : { unsure: true }
  }
  if (!text) return { unsure: answer.unsure }
  if (question.type === 'email') {
    const email = text.replace(/\s+/g, '')
    return { value: email, unsure: answer.unsure || !/^[^@]+@[^@]+\.[^@]+$/.test(email) }
  }
  return { value: text, unsure: answer.unsure || text.includes('[?]') }
}

/**
 * Group a scanned stack into forms. Pages are expected in order, each form's
 * pages together: a page starts a new form when its first question is no
 * later than the first question of the page before it (the questions have
 * started again), or when it is a question-less first page such as a cover.
 * Blank pages, pages of something else and forms nobody filled in are left
 * out, and reported so nothing disappears unnoticed.
 */
export function assembleDrafts(
  fields: FormFieldDef[], readings: Array<PageReading | null>,
): { drafts: PaperDraft[]; leftOut: LeftOutPage[] } {
  const questions = paperQuestions(fields)
  const byNumber = new Map(questions.map(q => [q.number, q]))
  interface Working { pages: number[]; answers: Map<number, ReadAnswer>; lastFirst: number }
  const forms: Working[] = []
  const leftOut: LeftOutPage[] = []
  let current: Working | null = null

  readings.forEach((reading, page) => {
    if (!reading) { leftOut.push({ page, reason: 'unread' }); return }
    if (reading.kind !== 'form') { leftOut.push({ page, reason: reading.kind }); return }
    const printed = [...reading.questions, ...reading.answers.map(a => a.question)]
    const first = printed.length ? Math.min(...printed) : null
    const startsNew = !current
      || (first != null ? first <= current.lastFirst : reading.startsForm && current.lastFirst > 0)
    if (startsNew) {
      current = { pages: [], answers: new Map(), lastFirst: 0 }
      forms.push(current)
    }
    const form = current!
    form.pages.push(page)
    if (first != null) form.lastFirst = first
    for (const answer of reading.answers) {
      const earlier = form.answers.get(answer.question)
      // A question that runs over a page break is read on both pages.
      form.answers.set(answer.question, earlier ? {
        question: answer.question,
        selected: Array.from(new Set([...earlier.selected, ...answer.selected])),
        text: [earlier.text, answer.text].filter(t => t && t.trim()).join('\n') || null,
        unsure: earlier.unsure || answer.unsure,
      } : answer)
    }
  })

  const drafts: PaperDraft[] = []
  for (const form of forms) {
    const data: Record<string, unknown> = {}
    const unsure: string[] = []
    for (const [number, answer] of Array.from(form.answers).sort((a, b) => a[0] - b[0])) {
      const question = byNumber.get(number)
      if (!question) continue
      const read = answerValue(question, answer)
      if (read.value !== undefined) data[question.key] = read.value
      if (read.unsure) unsure.push(question.key)
    }
    if (Object.keys(data).length === 0 && unsure.length === 0) {
      form.pages.forEach(page => leftOut.push({ page, reason: 'empty' }))
    } else {
      drafts.push({ pages: form.pages, data, unsure })
    }
  }
  return { drafts, leftOut: leftOut.sort((a, b) => a.page - b.page) }
}

/**
 * A reviewed paper form as it may be saved: only this form's answers, each in
 * the shape the public form page stores (see form-fields.ts). Anything else
 * the request carried is dropped.
 */
export function sanitisePaperData(fields: FormFieldDef[], data: unknown): Record<string, unknown> {
  const input = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  const out: Record<string, unknown> = {}
  for (const question of paperQuestions(fields)) {
    const value = input[question.key]
    if (question.type === 'subscribe') {
      if (value === true) out[question.key] = true
    } else if (question.type === 'rating') {
      const n = Number(value)
      if (value != null && value !== '' && Number.isInteger(n) && n >= 1 && n <= 5) out[question.key] = n
    } else if (question.type === 'checkbox') {
      const chosen = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
      const kept = question.options.length ? question.options.filter(o => chosen.includes(o)) : chosen
      if (kept.length) out[question.key] = kept
    } else if (question.type === 'number') {
      const digits = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
      if (digits && Number.isFinite(Number(digits))) out[question.key] = digits
    } else if (typeof value === 'string' && value.trim()) {
      const text = value.trim()
      if (CHOICE.has(question.type) && question.options.length && !question.options.includes(text)) continue
      out[question.key] = text
    }
  }
  return out
}

/**
 * Who a saved paper form adds to the mailing list: the form's opt-in box
 * ticked and an email address given, as for an online response.
 */
export function mailingOptIn(fields: FormFieldDef[], data: Record<string, unknown>): { email: string; name: string | null } | null {
  const answers = answerFields(fields ?? [])
  if (!answers.some(f => f.type === 'subscribe' && data[fieldKey(f)] === true)) return null
  const text = (match: (f: FormFieldDef) => boolean) => {
    const field = answers.find(match)
    const value = field ? data[fieldKey(field)] : null
    return typeof value === 'string' && value.trim() ? value.trim() : null
  }
  const email = text(f => f.type === 'email')
  return email ? { email, name: text(f => f.type === 'text' && /name/i.test(f.label)) } : null
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * When each form of a batch counts as received. An earlier day is taken at
 * midday UTC so it lands on that date wherever it is read; today, or no day
 * at all, dates the forms as they are saved. Forms are spaced a second apart
 * so the batch keeps its scanned order (response numbers follow
 * `submittedAt`). Returns null for a day that is not a real date or is in
 * the future.
 */
export function receivedTimes(receivedOn: unknown, count: number, now: Date = new Date()): Date[] | null {
  let start = now.getTime() - (count - 1) * 1000
  if (receivedOn != null && receivedOn !== '') {
    if (typeof receivedOn !== 'string' || !DAY.test(receivedOn)) return null
    const midday = new Date(`${receivedOn}T12:00:00Z`)
    if (Number.isNaN(midday.getTime()) || midday.toISOString().slice(0, 10) !== receivedOn) return null
    // The sender's "today" can be a calendar day ahead of UTC's, never more.
    if (midday.getTime() - now.getTime() > 36 * 3600 * 1000) return null
    if (midday.getTime() < now.getTime() - 12 * 3600 * 1000) start = midday.getTime()
  }
  return Array.from({ length: count }, (_, i) => new Date(start + i * 1000))
}
