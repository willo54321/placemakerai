import { describe, it, expect } from 'vitest'
import type { FormFieldDef } from './form-fields'
import { paperQuestions } from './paper-responses'
import { describeQuestion } from './response-reader'

const fields: FormFieldDef[] = [
  { id: 'name', type: 'text', label: 'Your name' },
  { id: 'email', type: 'email', label: 'Email address' },
  { id: 'view', type: 'radio', label: 'Overall view', options: ['Support', 'Oppose'] },
  { id: 'topics', type: 'checkbox', label: 'Topics', options: ['Traffic', 'Other'], specify: ['Other'] },
  { id: 'green', type: 'matrix', label: 'Green spaces', rows: ['Buffer'], options: ['Support', 'Oppose'] },
  { id: 'info', type: 'rating', label: 'Information quality' },
  { id: 'household', type: 'number', label: 'Household size' },
  { id: 'comments', type: 'textarea', label: 'Comments' },
  { id: 'news', type: 'subscribe', label: 'Keep me updated' },
]

describe('describeQuestion', () => {
  it('tells the reader each question\'s number, answer type and options', () => {
    expect(paperQuestions(fields).map(describeQuestion)).toEqual([
      'Q1 [short written answer] Your name',
      'Q2 [email address] Email address',
      'Q3 [choose one] Overall view — options: "Support", "Oppose"',
      'Q4 [choose any] Topics — options: "Traffic", "Other"',
      'Q5 [details] What the person wrote beside the option "Other" of Q4',
      'Q6 [choose one] Green spaces — Buffer — options: "Support", "Oppose"',
      'Q7 [rating 1 to 5] Information quality',
      'Q8 [number] Household size',
      'Q9 [written answer] Comments',
      'Q10 [tick box] Keep me updated',
    ])
  })
})
