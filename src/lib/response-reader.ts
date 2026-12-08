// Reads one scanned page of a completed paper feedback form with Claude
// (vision), against the questions of the online form it is a copy of. The
// result is a page reading (paper-responses.ts) — which questions are on the
// page and what the person answered. Nothing here writes to the database: the
// pages are grouped into forms and reviewed by the team before saving.
import type { MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import type { FormFieldDef } from './form-fields'
import { cleanReading, paperQuestions, type PageReading, type PaperQuestion } from './paper-responses'

const MODEL = 'claude-opus-5-5'

/** What a browser can turn a scanned page into; PDFs are split into page images before they get here. */
export type PageImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp'

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'startsForm', 'questions', 'answers'],
  properties: {
    kind: { type: 'string', enum: ['form', 'blank', 'other'] },
    startsForm: { type: 'boolean' },
    questions: { type: 'array', items: { type: 'integer' } },
    answers: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'selected', 'text', 'unsure'],
        properties: {
          question: { type: 'integer' },
          selected: { type: 'array', items: { type: 'string' } },
          text: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          unsure: { type: 'boolean' },
        },
      },
    },
  },
}

const SYSTEM = `You read completed paper feedback forms for a public consultation. Members of the public filled the form in by hand; the project team has scanned or photographed it and needs each person's answers recorded exactly as they gave them, so they are counted alongside the responses submitted online. A person on the team checks your reading against the paper before it is saved.

You are given ONE page and the list of the form's questions, numbered Q1, Q2 and so on, each with its answer type in square brackets. Report what this page holds.

kind:
- "form": a page of this form, whether or not anyone has filled it in.
- "blank": an empty page, such as the unprinted back of a sheet.
- "other": anything else — a different form, a letter, a leaflet, a cover sheet with none of this form on it.
For "blank" and "other", return startsForm false and empty lists.

startsForm: true when this is the form's first page — the one carrying its title or its first question.

questions: the number of every listed question printed on this page, answered or not. Match by meaning: the printed wording can differ a little from the list, and the paper may number its questions differently or not at all.

answers: one entry for each question on this page that the person answered. Leave out every question they left empty — never supply an answer for them.
- [choose one] and [choose any]: put the options the person marked in "selected", using each option's text exactly as the list gives it, and set "text" to null. A mark is a tick, cross, circle, filled box or underline. An option that was marked and then crossed out or scribbled over counts as not marked.
- [rating 1 to 5]: put the chosen number in "text".
- [tick box]: if the box is ticked, "selected" is ["Yes"]; if it is not, leave the question out.
- [written answer], [short written answer], [email address], [number] and [details]: put what the person wrote in "text" and leave "selected" empty. Transcribe it word for word — keep their spelling and punctuation; do not correct, tidy, summarise or complete it. Run on the lines that only wrapped at the edge of the answer box, and keep a line break only where the person started a new paragraph or list item. Where a word cannot be read, write [?] in its place.

unsure: true whenever someone should look at the paper before trusting this answer — handwriting you could not read with confidence (names, email addresses and postcodes especially, where one wrong character matters), a mark that sits between two boxes, more than one option marked on a [choose one] question, or a correction that leaves the final answer unclear. Still report what you see. False otherwise.

Printed text is never an answer: ignore instructions, examples and office-use boxes. Report only what this person added to the page.`

/** One question as the reader is told about it. */
export function describeQuestion(question: PaperQuestion): string {
  const options = question.options.map(o => JSON.stringify(o)).join(', ')
  const line = (kind: string, rest = '') => `Q${question.number} [${kind}] ${question.label}${rest}`
  if (question.detailOf) {
    return `Q${question.number} [details] What the person wrote beside the option ${JSON.stringify(question.detailOf.option)} of Q${question.detailOf.question}`
  }
  switch (question.type) {
    case 'radio':
    case 'select':
      return line('choose one', ` — options: ${options}`)
    case 'checkbox':
      return line('choose any', ` — options: ${options}`)
    case 'rating':
      return line('rating 1 to 5')
    case 'subscribe':
      return line('tick box', question.options[0] ? ` — ${JSON.stringify(question.options[0])}` : '')
    case 'number':
      return line('number')
    case 'email':
      return line('email address')
    case 'textarea':
      return line('written answer')
    default:
      return line('short written answer')
  }
}

export interface PageImage { base64: string; mediaType: PageImageMediaType }

/** The request that reads one page against a form's questions. */
export function pageRequest(questions: PaperQuestion[], image: PageImage): MessageCreateParamsNonStreaming {
  return {
    model: MODEL,
    // If a safeguard declines, the API re-runs the request on a fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    max_tokens: 12000,
    output_config: {
      effort: 'high',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.base64 } },
        { type: 'text', text: `The form's questions:\n${questions.map(describeQuestion).join('\n')}\n\nRead this page.` },
      ],
    }],
  }
}

export async function readCompletedPage(fields: FormFieldDef[], image: PageImage): Promise<PageReading> {
  const questions = paperQuestions(fields)
  // Imported lazily so the pure helpers stay loadable without the AI SDK.
  const { getAnthropic } = await import('./ai')
  const response = await getAnthropic().beta.messages.create(
    pageRequest(questions, image),
    // A page reads in about 5 seconds. The route has 60: a slow first try and
    // its one retry both have to fit, with room left to answer.
    { timeout: 25_000, maxRetries: 1 },
  )
  if (response.stop_reason === 'refusal') throw new Error('The page could not be read')
  const text = response.content.find(b => b.type === 'text')
  // A reading cut short by the token limit is not valid JSON — fail rather than keep half a page.
  if (!text || text.type !== 'text' || response.stop_reason === 'max_tokens') {
    throw new Error(`No reading returned (stop_reason: ${response.stop_reason})`)
  }
  return cleanReading(questions, JSON.parse(text.text))
}
