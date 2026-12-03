import { describe, it, expect } from 'vitest'
import { enquiryReference } from './reference'

describe('enquiryReference', () => {
  it('formats the tail of a cuid as a readable code', () => {
    expect(enquiryReference('cmx313cze000222wlxfcl5jm7')).toBe('ENQ-CL5JM7')
  })

  it('ignores punctuation and uppercases', () => {
    expect(enquiryReference('abc-def_ghij')).toBe('ENQ-EFGHIJ')
  })

  it('returns nothing when there is no id to shorten', () => {
    expect(enquiryReference('')).toBe('')
  })
})
