/**
 * A reference a member of the public can read out or write down, derived from
 * the enquiry id so the team can still match it back (the id ends with the
 * same characters).
 */
export function enquiryReference(id: string): string {
  const tail = id.replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase()
  return tail ? `ENQ-${tail}` : ''
}
