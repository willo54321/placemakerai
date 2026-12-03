/**
 * Inbox order: newest activity first, so the list matches the timestamp each
 * row shows. Ordering by creation time alone contradicts the dates on screen
 * as soon as an older thread gets a new reply. Creation time is the tiebreak.
 */
export function byLatestActivity<T extends { lastActivityAt: Date; createdAt: Date }>(a: T, b: T): number {
  return (
    b.lastActivityAt.getTime() - a.lastActivityAt.getTime() ||
    b.createdAt.getTime() - a.createdAt.getTime()
  )
}
