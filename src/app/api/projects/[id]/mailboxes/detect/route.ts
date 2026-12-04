import { NextResponse } from 'next/server'
import { Resolver } from 'dns/promises'
import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { getSenderDomain, inboundEmailEnabled } from '@/lib/email-identity'
import { mailProviderFromMx, type MailProvider } from '@/lib/mailbox-rules'
import { rateLimitResponse } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// POST - Who hosts an email address, from its domain's public MX records, so
// the "Connect a project inbox" flow can say up front whether the mailbox can be
// connected. `logAddress` is the project address to CC instead when it can't
// (null when inbound email isn't set up).
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied
  const limited = await rateLimitResponse(request, 'mailbox-detect', 20, 60_000, params.id)
  if (limited) return limited

  const body = await request.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'Enter the mailbox email address.' }, { status: 400 })
  }

  let provider: MailProvider = 'unknown'
  try {
    const resolver = new Resolver({ timeout: 3000, tries: 2 })
    provider = mailProviderFromMx(await resolver.resolveMx(email.slice(email.lastIndexOf('@') + 1)))
  } catch (err) {
    const code = (err as { code?: string } | null)?.code
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return NextResponse.json({ error: "That address can't receive email. Check it for typos." }, { status: 400 })
    }
    // A DNS hiccup shouldn't block the flow: the sign-in itself is the real test.
  }

  const project = await prisma.project.findUnique({ where: { id: params.id }, select: { emailLocalPart: true } })
  const logAddress = inboundEmailEnabled() && project?.emailLocalPart
    ? `${project.emailLocalPart}@${getSenderDomain()}`
    : null
  return NextResponse.json({ provider, logAddress })
}
