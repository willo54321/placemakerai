import { describe, it, expect, vi, afterEach } from 'vitest'
import { clearRateLimit, rateLimit, rateLimitBucketCount } from './rate-limit'

describe('rateLimit', () => {
  it('allows up to the limit then blocks with a retry delay', () => {
    const key = `test:${Math.random()}`
    for (let i = 0; i < 3; i++) expect(rateLimit(key, 3, 60_000).ok).toBe(true)

    const blocked = rateLimit(key, 3, 60_000)
    expect(blocked.ok).toBe(false)
    expect(blocked.retryAfter).toBeGreaterThan(0)
  })

  it('clearRateLimit releases the bucket so the full allowance returns', () => {
    const key = `test:${Math.random()}`
    for (let i = 0; i < 3; i++) rateLimit(key, 3, 60_000)
    expect(rateLimit(key, 3, 60_000).ok).toBe(false)

    clearRateLimit(key)
    for (let i = 0; i < 3; i++) expect(rateLimit(key, 3, 60_000).ok).toBe(true)
    expect(rateLimit(key, 3, 60_000).ok).toBe(false)
  })

  it('clearRateLimit on an unknown key is a no-op', () => {
    expect(() => clearRateLimit(`test:${Math.random()}`)).not.toThrow()
  })
})

describe('expired bucket eviction', () => {
  afterEach(() => vi.useRealTimers())

  it('drops windows that have elapsed, so the map does not grow for every IP ever seen', () => {
    vi.useFakeTimers()
    // Ahead of real time: the sweep is throttled against the last sweep,
    // which earlier tests in this file already stamped at the real clock.
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    for (let i = 0; i < 25; i++) rateLimit(`sweep:${i}`, 5, 1_000)
    const before = rateLimitBucketCount()
    expect(before).toBeGreaterThanOrEqual(25)

    // Past both the 1s windows and the 60s sweep interval.
    vi.setSystemTime(new Date('2030-01-01T00:02:00Z'))
    rateLimit('sweep:trigger', 5, 1_000)

    expect(rateLimitBucketCount()).toBeLessThan(before)
  })
})
