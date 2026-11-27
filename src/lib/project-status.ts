/**
 * Whether a project is still collecting from the public.
 *
 * `status` is shown to admins as LIVE / CLOSED / ARCHIVED and the schema calls
 * CLOSED "consultation period ended" — but nothing used to enforce it, so a
 * closed consultation went on accepting pins, responses, enquiries and signups.
 * Every public submission path goes through this, so "closed" means closed
 * wherever the public can reach.
 */

export type ProjectStatusLike = 'LIVE' | 'CLOSED' | 'ARCHIVED' | string | null | undefined

/** Open unless explicitly closed: an unset status must not lock a project out. */
export function isAcceptingSubmissions(status: ProjectStatusLike): boolean {
  return status !== 'CLOSED' && status !== 'ARCHIVED'
}

/** Message shown to someone who tries to submit after the consultation ends. */
export function closedMessage(status: ProjectStatusLike): string {
  return status === 'ARCHIVED'
    ? 'This consultation has been archived and is no longer accepting responses.'
    : 'This consultation has closed and is no longer accepting responses.'
}
