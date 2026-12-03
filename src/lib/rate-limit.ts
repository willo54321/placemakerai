import { NextResponse } from 'next/server'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

/**
 * Rate limiter for public write endpoints.
 *
 * When Upstash REST credentials are set, limits are enforced globally via a
 * shared Redis sliding window — the same bucket regardless of which
 * serverless instance handles the request. The Vercel Upstash Marketplace
 * integration injects them as KV_REST_API_URL / KV_REST_API_TOKEN; a manually
 * configured UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN pair takes
 * precedence when both exist.
 *
 * Without those env vars (local dev, or before the integration is added) it
 * falls back to the original per-instance in-memory limiter: still a useful
 * first line of defence against scripted abuse, but not a global guarantee.
 * Redis errors also fall back to memory rather than failing open.
 */
type Bucket = { count: number; resetAt: number }
const buckets = new Map<string, Bucket>()

const redisUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
const redis = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null

// One Ratelimit per (scope, limit, window) combination, created lazily.
const limiters = new Map<string, Ratelimit>()
function getLimiter(scope: string, limit: number, windowMs: number): Ratelimit {
  const key = `${scope}:${limit}:${windowMs}`
  let limiter = limiters.get(key)
  if (!limiter) {
    limiter = new Ratelimit({
      redis: redis!,
      limiter: Ratelimit.slidingWindow(limit, `${windowMs} ms`),
      prefix: `rl:${scope}`,
    })
    limiters.set(key, limiter)
  }
  return limiter
}

export function getClientIp(request: Request): string {
  const h = request.headers
  const fwd = h.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0].trim()
  return h.get('x-real-ip') || 'unknown'
}

/**
 * Register a hit for `key` against the in-memory fallback limiter.
 * Returns { ok:false } when the limit is exceeded.
 */
/**
 * Drop windows that have already elapsed. Without this the map grows for every
 * key ever seen — one entry per visitor IP per endpoint — on a long-lived
 * instance. Swept on a timer rather than on every call so a burst of requests
 * doesn't walk the whole map each time.
 */
let lastSweep = 0
function sweepExpired(now: number): void {
  if (now - lastSweep < 60_000) return
  lastSweep = now
  // forEach, not for..of: tsconfig targets es5 and will not iterate a Map.
  const stale: string[] = []
  buckets.forEach((bucket, key) => { if (bucket.resetAt < now) stale.push(key) })
  for (const key of stale) buckets.delete(key)
}

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): { ok: boolean; retryAfter: number } {
  const now = Date.now()
  sweepExpired(now)
  const bucket = buckets.get(key)

  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, retryAfter: 0 }
  }

  if (bucket.count >= limit) {
    return { ok: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) }
  }

  bucket.count++
  return { ok: true, retryAfter: 0 }
}

/**
 * Forget the hits recorded for `key` — used when an attempt turns out to be
 * legitimate (a correct password) and so should not count towards a lockout.
 */
/** How many windows are being tracked in memory. For diagnostics and tests. */
export function rateLimitBucketCount(): number {
  return buckets.size
}

export function clearRateLimit(key: string): void {
  buckets.delete(key)
}

function tooManyRequests(retryAfter: number) {
  return NextResponse.json(
    { error: 'Too many requests. Please slow down and try again shortly.' },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } }
  )
}

/**
 * Convenience guard for route handlers. Returns a 429 NextResponse to return
 * immediately when rate limited, or `null` to proceed.
 */
export async function rateLimitResponse(
  request: Request,
  scope: string,
  limit: number,
  windowMs: number,
  /**
   * Narrows the bucket beyond the caller's IP — pass a project id so that busy
   * traffic to one consultation cannot exhaust the allowance for every other
   * one behind the same office NAT or CDN egress address. It goes in the
   * identity rather than the scope so the limiter cache stays one per scope.
   */
  bucket?: string
): Promise<NextResponse | null> {
  const ip = getClientIp(request)
  const identity = bucket ? `${ip}:${bucket}` : ip

  if (redis) {
    try {
      const result = await getLimiter(scope, limit, windowMs).limit(identity)
      if (result.success) return null
      const retryAfter = Math.max(
        1,
        Math.ceil((result.reset - Date.now()) / 1000)
      )
      return tooManyRequests(retryAfter)
    } catch (error) {
      console.error(`Rate limit Redis error (scope ${scope}):`, error)
      // Fall through to the in-memory limiter.
    }
  }

  const { ok, retryAfter } = rateLimit(`${scope}:${identity}`, limit, windowMs)
  return ok ? null : tooManyRequests(retryAfter)
}
