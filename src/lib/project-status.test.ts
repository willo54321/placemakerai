import { describe, it, expect } from 'vitest'
import { isAcceptingSubmissions, closedMessage } from './project-status'

describe('isAcceptingSubmissions', () => {
  it('accepts while live', () => {
    expect(isAcceptingSubmissions('LIVE')).toBe(true)
  })

  it('refuses once closed or archived', () => {
    expect(isAcceptingSubmissions('CLOSED')).toBe(false)
    expect(isAcceptingSubmissions('ARCHIVED')).toBe(false)
  })

  it('stays open when the status is missing, so no project is locked out by a null', () => {
    expect(isAcceptingSubmissions(null)).toBe(true)
    expect(isAcceptingSubmissions(undefined)).toBe(true)
    expect(isAcceptingSubmissions('')).toBe(true)
  })
})

describe('closedMessage', () => {
  it('distinguishes closed from archived', () => {
    expect(closedMessage('CLOSED')).toMatch(/closed/i)
    expect(closedMessage('ARCHIVED')).toMatch(/archived/i)
  })
})
