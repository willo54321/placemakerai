import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { openSecret, sealSecret, secretBoxEnabled } from './secret-box'

describe('secret box', () => {
  const original = process.env.MAILBOX_ENCRYPTION_KEY
  beforeEach(() => { process.env.MAILBOX_ENCRYPTION_KEY = 'test-key-one' })
  afterEach(() => {
    if (original === undefined) delete process.env.MAILBOX_ENCRYPTION_KEY
    else process.env.MAILBOX_ENCRYPTION_KEY = original
  })

  it('round-trips a password', () => {
    const sealed = sealSecret('pässword with spaces & symbols!')
    expect(sealed.startsWith('v1.')).toBe(true)
    expect(sealed).not.toContain('pässword')
    expect(openSecret(sealed)).toBe('pässword with spaces & symbols!')
  })

  it('seals the same value differently each time', () => {
    expect(sealSecret('same')).not.toBe(sealSecret('same'))
  })

  it('refuses a value sealed under another key', () => {
    const sealed = sealSecret('secret')
    process.env.MAILBOX_ENCRYPTION_KEY = 'test-key-two'
    expect(() => openSecret(sealed)).toThrow()
  })

  it('refuses a tampered value', () => {
    const parts = sealSecret('secret').split('.')
    parts[3] = Buffer.from('other!').toString('base64url')
    expect(() => openSecret(parts.join('.'))).toThrow()
    expect(() => openSecret('not-a-sealed-value')).toThrow()
  })

  it('is off without a key', () => {
    delete process.env.MAILBOX_ENCRYPTION_KEY
    expect(secretBoxEnabled()).toBe(false)
    expect(() => sealSecret('secret')).toThrow()
    process.env.MAILBOX_ENCRYPTION_KEY = '  '
    expect(secretBoxEnabled()).toBe(false)
  })
})
