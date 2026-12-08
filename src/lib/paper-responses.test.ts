import { describe, it, expect } from 'vitest'
import { answerFields, fieldKey, type FormFieldDef } from './form-fields'
import {
  answerValue, assembleDrafts, cleanReading, mailingOptIn, paperQuestions, receivedTimes, sanitisePaperData,
  type PageReading, type PaperQuestion, type ReadAnswer,
} from './paper-responses'

const fields: FormFieldDef[] = [
  { id: 'intro', type: 'heading', label: 'About you' },
  { id: 'name', type: 'text', label: 'Your name' },
  { id: 'email', type: 'email', label: 'Email address' },
  { id: 'view', type: 'radio', label: 'Overall view', options: ['Support', 'Neutral', 'Oppose'] },
  { id: 'topics', type: 'checkbox', label: 'Topics', options: ['Traffic', 'Wildlife', 'Other – please specify'], specify: ['Other – please specify'] },
  { id: 'green', type: 'matrix', label: 'Green spaces', rows: ['Buffer', 'Play area'], options: ['Support', 'Oppose'] },
  { id: 'info', type: 'rating', label: 'Information quality' },
  { id: 'household', type: 'number', label: 'Household size' },
  { id: 'comments', type: 'textarea', label: 'Comments' },
  { id: 'news', type: 'subscribe', label: 'Keep me updated' },
]

const questions = paperQuestions(fields)
const q = (key: string): PaperQuestion => questions.find(x => x.key === key)!
const read = (key: string, a: Partial<ReadAnswer> = {}): ReadAnswer =>
  ({ question: q(key).number, selected: [], text: null, unsure: false, ...a })
const page = (p: Partial<PageReading> = {}): PageReading =>
  ({ kind: 'form', startsForm: false, questions: [], answers: [], ...p })

describe('paperQuestions', () => {
  it('numbers the answers a response holds, under the keys they are stored by', () => {
    expect(questions.map(x => x.key)).toEqual(answerFields(fields).map(f => fieldKey(f)))
    expect(questions.map(x => x.number)).toEqual(questions.map((_, i) => i + 1))
    expect(questions.map(x => x.key)).toEqual([
      'name', 'email', 'view', 'topics', 'topics:specify:2', 'green:0', 'green:1', 'info', 'household', 'comments', 'news',
    ])
  })

  it('ties a "please specify" box to its option and question', () => {
    expect(q('topics:specify:2').detailOf).toEqual({ question: q('topics').number, option: 'Other – please specify' })
    expect(q('topics').detailOf).toBeUndefined()
  })

  it('turns each matrix row into a choose-one question', () => {
    expect(q('green:1')).toMatchObject({ type: 'radio', label: 'Green spaces — Play area', options: ['Support', 'Oppose'] })
  })
})

describe('cleanReading', () => {
  it('keeps only this form\'s questions and well-formed answers', () => {
    const reading = cleanReading(questions, {
      kind: 'form', startsForm: true, questions: [3, 1, 1, 99],
      answers: [
        { question: 1, selected: [], text: 'Sam Reed', unsure: false },
        { question: 99, selected: [], text: 'nothing', unsure: false },
        { question: 3, selected: ['Oppose', 7], text: 12, unsure: 'yes' },
      ],
    })
    expect(reading).toEqual({
      kind: 'form', startsForm: true, questions: [1, 3],
      answers: [
        { question: 1, selected: [], text: 'Sam Reed', unsure: false },
        { question: 3, selected: ['Oppose'], text: null, unsure: false },
      ],
    })
  })

  it('empties a page that is not the form', () => {
    expect(cleanReading(questions, { kind: 'blank', startsForm: true, questions: [1], answers: [{ question: 1, selected: [], text: 'x', unsure: false }] }))
      .toEqual({ kind: 'blank', startsForm: false, questions: [], answers: [] })
    expect(cleanReading(questions, { kind: 'other' }).kind).toBe('other')
  })

  it('survives a reading that is not an object', () => {
    expect(cleanReading(questions, null)).toEqual({ kind: 'form', startsForm: false, questions: [], answers: [] })
  })
})

describe('answerValue', () => {
  it('stores writing as written and flags unreadable words', () => {
    expect(answerValue(q('comments'), read('comments', { text: '  Too many lorries\non Mill Lane ' })))
      .toEqual({ value: 'Too many lorries\non Mill Lane', unsure: false })
    expect(answerValue(q('comments'), read('comments', { text: 'The [?] is too close' })).unsure).toBe(true)
    expect(answerValue(q('comments'), read('comments', { text: '   ' }))).toEqual({ unsure: false })
  })

  it('takes one option on a choose-one question, in the form\'s spelling', () => {
    expect(answerValue(q('view'), read('view', { selected: ['oppose '] }))).toEqual({ value: 'Oppose', unsure: false })
    // Written rather than ticked.
    expect(answerValue(q('view'), read('view', { text: 'Support' }))).toEqual({ value: 'Support', unsure: false })
  })

  it('leaves a choose-one question for the reviewer when two boxes are marked', () => {
    expect(answerValue(q('view'), read('view', { selected: ['Support', 'Oppose'] }))).toEqual({ unsure: true })
  })

  it('flags a marked option the form does not have', () => {
    expect(answerValue(q('view'), read('view', { selected: ['Strongly oppose'] }))).toEqual({ unsure: true })
    expect(answerValue(q('topics'), read('topics', { selected: ['Traffic', 'Noise'] }))).toEqual({ value: ['Traffic'], unsure: true })
  })

  it('keeps every marked option on a choose-any question, in the form\'s order', () => {
    expect(answerValue(q('topics'), read('topics', { selected: ['Other - please specify', 'Traffic'] })))
      .toEqual({ value: ['Traffic', 'Other – please specify'], unsure: false })
  })

  it('does not match options that differ only by punctuation', () => {
    const years: PaperQuestion = { number: 1, key: 'years', type: 'radio', label: 'How long?', options: ['< 5 years', '> 5 years'] }
    expect(answerValue(years, { question: 1, selected: ['> 5 years'], text: null, unsure: false })).toEqual({ value: '> 5 years', unsure: false })
  })

  it('reads a rating as a whole number from 1 to 5', () => {
    expect(answerValue(q('info'), read('info', { text: '4' }))).toEqual({ value: 4, unsure: false })
    expect(answerValue(q('info'), read('info', { selected: ['2'] }))).toEqual({ value: 2, unsure: false })
    expect(answerValue(q('info'), read('info', { text: '7' }))).toEqual({ unsure: true })
    expect(answerValue(q('info'), read('info', { text: 'good' }))).toEqual({ unsure: true })
  })

  it('keeps a number as the public form stores it', () => {
    expect(answerValue(q('household'), read('household', { text: '1,200' }))).toEqual({ value: '1200', unsure: false })
    expect(answerValue(q('household'), read('household', { text: 'two' }))).toEqual({ unsure: true })
  })

  it('flags an email address that cannot be one', () => {
    expect(answerValue(q('email'), read('email', { text: 'sam.reed @example.com' }))).toEqual({ value: 'sam.reed@example.com', unsure: false })
    expect(answerValue(q('email'), read('email', { text: 'sam.reed at example' }))).toEqual({ value: 'sam.reedatexample', unsure: true })
  })

  it('opts in to the mailing list only on a clear tick', () => {
    expect(answerValue(q('news'), read('news', { selected: ['Yes'] }))).toEqual({ value: true, unsure: false })
    expect(answerValue(q('news'), read('news', { selected: ['Yes'], unsure: true }))).toEqual({ unsure: true })
    expect(answerValue(q('news'), read('news'))).toEqual({ unsure: false })
  })
})

describe('assembleDrafts', () => {
  const n = (key: string) => q(key).number
  const front = (name: string, view: string) => page({
    startsForm: true,
    questions: [n('name'), n('email'), n('view'), n('topics'), n('topics:specify:2')],
    answers: [read('name', { text: name }), read('view', { selected: [view] })],
  })
  const back = (comments: string | null) => page({
    questions: [n('green:0'), n('green:1'), n('info'), n('household'), n('comments'), n('news')],
    answers: comments ? [read('comments', { text: comments })] : [],
  })

  it('groups a stack of two-page forms', () => {
    const { drafts, leftOut } = assembleDrafts(fields, [front('Sam Reed', 'Oppose'), back('Too big'), front('Jo Park', 'Support'), back(null)])
    expect(leftOut).toEqual([])
    expect(drafts).toEqual([
      { pages: [0, 1], data: { name: 'Sam Reed', view: 'Oppose', comments: 'Too big' }, unsure: [] },
      { pages: [2, 3], data: { name: 'Jo Park', view: 'Support' }, unsure: [] },
    ])
  })

  it('treats each page as a form when the form fits on one', () => {
    const one = (name: string) => page({ startsForm: true, questions: questions.map(x => x.number), answers: [read('name', { text: name })] })
    expect(assembleDrafts(fields, [one('A'), one('B'), one('C')]).drafts.map(d => d.pages)).toEqual([[0], [1], [2]])
  })

  it('leaves out blank pages, other documents and unread pages without splitting the form around them', () => {
    const { drafts, leftOut } = assembleDrafts(fields, [
      front('Sam Reed', 'Oppose'), page({ kind: 'blank' }), back('Too big'), page({ kind: 'other' }), null,
    ])
    expect(drafts.map(d => d.pages)).toEqual([[0, 2]])
    expect(leftOut).toEqual([{ page: 1, reason: 'blank' }, { page: 3, reason: 'other' }, { page: 4, reason: 'unread' }])
  })

  it('joins an answer that runs over a page break', () => {
    const first = page({ startsForm: true, questions: [n('name'), n('comments')], answers: [read('name', { text: 'Sam' }), read('comments', { text: 'The road is' })] })
    const second = page({ questions: [n('comments'), n('news')], answers: [read('comments', { text: 'far too narrow', unsure: true })] })
    const { drafts } = assembleDrafts(fields, [first, second])
    expect(drafts).toEqual([{ pages: [0, 1], data: { name: 'Sam', comments: 'The road is\nfar too narrow' }, unsure: ['comments'] }])
  })

  it('starts a new form at a cover page with no questions on it', () => {
    const cover = page({ startsForm: true })
    const { drafts } = assembleDrafts(fields, [cover, front('Sam', 'Oppose'), back(null), cover, front('Jo', 'Support'), back(null)])
    expect(drafts.map(d => d.pages)).toEqual([[0, 1, 2], [3, 4, 5]])
  })

  it('reports a form nobody filled in instead of saving it', () => {
    const empty = page({ startsForm: true, questions: [n('name'), n('view')] })
    const { drafts, leftOut } = assembleDrafts(fields, [front('Sam', 'Oppose'), back(null), empty, back(null)])
    expect(drafts.map(d => d.pages)).toEqual([[0, 1]])
    expect(leftOut).toEqual([{ page: 2, reason: 'empty' }, { page: 3, reason: 'empty' }])
  })

  it('keeps a form whose only answers need checking', () => {
    const doubtful = page({ startsForm: true, questions: [n('view')], answers: [read('view', { selected: ['Support', 'Oppose'] })] })
    expect(assembleDrafts(fields, [doubtful]).drafts).toEqual([{ pages: [0], data: {}, unsure: ['view'] }])
  })

  it('groups by answers when the reading lists no printed questions', () => {
    const a = page({ answers: [read('name', { text: 'Sam' })] })
    const b = page({ answers: [read('comments', { text: 'Fine' })] })
    expect(assembleDrafts(fields, [a, b, a]).drafts.map(d => d.pages)).toEqual([[0, 1], [2]])
  })
})

describe('sanitisePaperData', () => {
  it('keeps each answer in the shape the public form saves', () => {
    expect(sanitisePaperData(fields, {
      name: ' Sam Reed ', view: 'Oppose', topics: ['Other – please specify', 'Traffic'], 'topics:specify:2': 'Dust',
      'green:0': 'Support', info: '4', household: 3, comments: 'Too big', news: true,
    })).toEqual({
      name: 'Sam Reed', view: 'Oppose', topics: ['Traffic', 'Other – please specify'], 'topics:specify:2': 'Dust',
      'green:0': 'Support', info: 4, household: '3', comments: 'Too big', news: true,
    })
  })

  it('drops anything that is not an answer to this form', () => {
    expect(sanitisePaperData(fields, {
      view: 'Maybe', topics: ['Noise'], info: 9, household: 'lots', news: 'yes', name: '   ', intro: 'x', gdprConsent: true, extra: 'x',
    })).toEqual({})
    expect(sanitisePaperData(fields, null)).toEqual({})
    expect(sanitisePaperData(fields, ['name'])).toEqual({})
  })
})

describe('mailingOptIn', () => {
  it('joins the mailing list on a ticked box and an email address', () => {
    expect(mailingOptIn(fields, { name: 'Sam Reed', email: 'sam@example.com', news: true })).toEqual({ email: 'sam@example.com', name: 'Sam Reed' })
    expect(mailingOptIn(fields, { email: 'sam@example.com', news: true })).toEqual({ email: 'sam@example.com', name: null })
  })

  it('adds nobody without both', () => {
    expect(mailingOptIn(fields, { name: 'Sam Reed', email: 'sam@example.com' })).toBeNull()
    expect(mailingOptIn(fields, { name: 'Sam Reed', news: true })).toBeNull()
    expect(mailingOptIn(fields.filter(f => f.type !== 'subscribe'), { email: 'sam@example.com', news: true })).toBeNull()
  })
})

describe('receivedTimes', () => {
  const now = new Date('2026-12-07T16:00:00Z')

  it('dates forms received today as they are saved, in scanned order', () => {
    const times = receivedTimes('2026-12-07', 3, now)!
    expect(times.map(t => t.toISOString())).toEqual(['2026-12-07T15:59:58.000Z', '2026-12-07T15:59:59.000Z', '2026-12-07T16:00:00.000Z'])
    expect(receivedTimes(undefined, 1, now)).toEqual([now])
    expect(receivedTimes('', 1, now)).toEqual([now])
  })

  it('dates forms received on an earlier day at midday on that day', () => {
    expect(receivedTimes('2026-11-20', 2, now)!.map(t => t.toISOString())).toEqual(['2026-11-20T12:00:00.000Z', '2026-11-20T12:00:01.000Z'])
  })

  it('accepts the day after for someone ahead of UTC, and nothing later', () => {
    expect(receivedTimes('2026-12-08', 1, now)).toEqual([now])
    expect(receivedTimes('2026-12-10', 1, now)).toBeNull()
  })

  it('refuses anything that is not a real day', () => {
    expect(receivedTimes('2026-02-30', 1, now)).toBeNull()
    expect(receivedTimes('07/12/2026', 1, now)).toBeNull()
    expect(receivedTimes(20261207, 1, now)).toBeNull()
  })
})
