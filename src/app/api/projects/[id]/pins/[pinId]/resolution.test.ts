import { describe, it, expect } from 'vitest'
import { resolutionUpdate } from './resolution'

describe('resolutionUpdate', () => {
  const now = new Date('2026-11-30T10:00:00Z')

  it('stamps resolvedAt and stores trimmed notes when resolving', () => {
    expect(resolutionUpdate({ resolved: true, resolvedNotes: '  Hoarding repaired  ' }, now)).toEqual({
      resolved: true,
      resolvedAt: now,
      resolvedNotes: 'Hoarding repaired',
    })
  })

  it('leaves notes untouched when reopening', () => {
    const update = resolutionUpdate({ resolved: false }, now)
    expect(update).toEqual({ resolved: false, resolvedAt: null })
    expect('resolvedNotes' in update).toBe(false)
  })

  it('leaves notes untouched when resolving without notes', () => {
    expect('resolvedNotes' in resolutionUpdate({ resolved: true }, now)).toBe(false)
  })

  it('clears notes when an empty string is sent explicitly', () => {
    expect(resolutionUpdate({ resolved: true, resolvedNotes: '   ' }, now).resolvedNotes).toBeNull()
  })

  it('caps long notes', () => {
    const notes = resolutionUpdate({ resolved: true, resolvedNotes: 'x'.repeat(2500) }, now).resolvedNotes
    expect(notes).toHaveLength(2000)
  })

  it('ignores a non-string notes value', () => {
    expect('resolvedNotes' in resolutionUpdate({ resolved: false, resolvedNotes: 42 }, now)).toBe(false)
  })
})
