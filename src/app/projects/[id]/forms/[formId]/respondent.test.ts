import { describe, it, expect } from 'vitest'
import { findRespondent } from './respondent'
import type { FormFieldDef } from '@/lib/form-fields'

const builtHere: FormFieldDef[] = [
  { id: 1796028929971, type: 'radio', label: 'Do you support the proposals?', options: ['Support', 'Oppose'] },
  { id: 1796028932390, type: 'text', label: 'Your name' },
  { id: 1796028932873, type: 'email', label: 'Your email address' },
]

describe('findRespondent', () => {
  it('resolves answers keyed by field id, as Placemaker forms store them', () => {
    expect(findRespondent(builtHere, {
      '1796028929971': 'Support',
      '1796028932390': ' Jo Hart ',
      '1796028932873': 'jo.hart@example.com',
    })).toEqual({ name: 'Jo Hart', email: 'jo.hart@example.com', keys: ['1796028932390', '1796028932873'] })
  })

  it('resolves answers keyed by label, as external submissions store them', () => {
    expect(findRespondent(builtHere, { 'Your email address': 'sam@example.com' }))
      .toEqual({ name: undefined, email: 'sam@example.com', keys: ['Your email address'] })
  })

  it('falls back to plain keys when no field definition matches', () => {
    expect(findRespondent([], { fullName: 'Priya Raman', email: 'priya@example.com' }))
      .toEqual({ name: 'Priya Raman', email: 'priya@example.com', keys: ['fullName', 'email'] })
  })

  it('ignores name questions that are not about the respondent', () => {
    const fields: FormFieldDef[] = [
      { id: 'org', type: 'text', label: 'Name of your organisation' },
      { id: 'pc', type: 'text', label: 'Your postcode' },
    ]
    expect(findRespondent(fields, { org: 'Hartley Green Society', pc: 'TN24 9QE' }))
      .toEqual({ name: undefined, email: undefined, keys: [] })
  })

  it('skips blank answers and values that are not an address', () => {
    expect(findRespondent(builtHere, { '1796028932390': '   ', '1796028932873': 'no thanks' }))
      .toEqual({ name: undefined, email: undefined, keys: [] })
  })
})
