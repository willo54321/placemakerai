import { describe, it, expect } from 'vitest'
import { byLatestActivity } from './order'

describe('byLatestActivity', () => {
  const row = (createdAt: string, lastActivityAt: string) => ({
    createdAt: new Date(createdAt),
    lastActivityAt: new Date(lastActivityAt),
  })

  it('puts a recently replied-to old thread above a newer quiet one', () => {
    const replied = row('2026-11-01T09:00:00Z', '2026-11-30T09:31:00Z')
    const quiet = row('2026-11-30T09:15:00Z', '2026-11-30T09:15:00Z')
    expect([quiet, replied].sort(byLatestActivity)).toEqual([replied, quiet])
  })

  it('falls back to creation time when activity times match', () => {
    const same = '2026-11-30T09:00:00Z'
    const older = row('2026-11-29T08:00:00Z', same)
    const newer = row('2026-11-30T08:00:00Z', same)
    expect([older, newer].sort(byLatestActivity)).toEqual([newer, older])
  })
})
