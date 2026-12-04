import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { Check, MapPin, X } from 'lucide-react'
import { connectorBaseFromHeaders, isProduction } from '@/lib/connector/base'
import { checkAuthorizeRequest, mintConsentTicket, type AuthorizeQuery } from '@/lib/connector/oauth'
import { getCurrentUser } from '@/lib/permissions'
import ConsentForm from './ConsentForm'

// Where Claude sends a person to approve the connector (the OAuth
// authorization endpoint). Only a signed-in super admin can approve, and only
// a request that would hand the result back to Claude gets as far as a button.

export const metadata = { title: 'Connect Claude — Placemaker' }

const QUERY_KEYS: Array<keyof AuthorizeQuery> = [
  'response_type',
  'client_id',
  'redirect_uri',
  'state',
  'code_challenge',
  'code_challenge_method',
  'resource',
]

const CAN = [
  'Create new projects',
  'Change the settings of projects it created',
  'Add a site boundary, the MP and councillors to them',
  'Invite people to them by email',
  'Connect a project inbox to them',
]

const CANNOT = [
  'Open or change any other project',
  'Read feedback, enquiries or emails',
  'Delete anything',
]

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="w-full max-w-md">
      <div className="bg-white rounded-xl shadow-lg p-8">
        <div className="flex items-center justify-center gap-3 mb-8">
          <div className="w-10 h-10 bg-brand-600 rounded-lg flex items-center justify-center">
            <MapPin className="w-6 h-6 text-white" />
          </div>
          <span className="text-xl font-semibold text-slate-900">Placemaker</span>
        </div>
        <h1 className="text-2xl font-semibold text-slate-900 text-center mb-6">{title}</h1>
        {children}
      </div>
    </div>
  )
}

export default async function AuthorizePage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await props.searchParams
  const query: AuthorizeQuery = {}
  for (const key of QUERY_KEYS) {
    const value = params[key]
    if (typeof value === 'string') query[key] = value
  }

  const base = connectorBaseFromHeaders(await headers())
  const request = checkAuthorizeRequest(query, base, isProduction())
  if (request.kind === 'refuse') {
    return (
      <Card title="Can’t connect">
        <p className="bg-red-50 text-red-600 text-sm p-3 rounded-lg">{request.reason}</p>
      </Card>
    )
  }
  if (request.kind === 'reject') redirect(request.redirectTo)

  const user = await getCurrentUser()
  if (!user) {
    const back = `/oauth/authorize?${new URLSearchParams(query as Record<string, string>).toString()}`
    redirect(`/login?callbackUrl=${encodeURIComponent(back)}`)
  }
  if (user.systemRole !== 'SUPER_ADMIN') {
    return (
      <Card title="Can’t connect">
        <p className="bg-red-50 text-red-600 text-sm p-3 rounded-lg">
          Only a Placemaker super admin can connect Claude. You are signed in as {user.email}.
        </p>
      </Card>
    )
  }

  const ticket = mintConsentTicket({
    userId: user.id,
    clientId: request.client.id,
    redirectUri: request.redirectUri,
    state: request.state,
    codeChallenge: request.codeChallenge,
  })
  const destination = new URL(request.redirectUri).host

  return (
    <Card title="Connect Claude to Placemaker">
      <p className="text-sm text-slate-600 mb-6">
        <span className="font-medium text-slate-900">{request.client.name ?? 'Claude'}</span> is asking to work in
        Placemaker as {user.email}. Access is handed to{' '}
        <span className="font-medium text-slate-900">{destination}</span>.
      </p>

      <ul className="space-y-2 mb-4">
        {CAN.map(line => (
          <li key={line} className="flex items-start gap-2.5 text-sm text-slate-700">
            <Check size={16} className="text-brand-600 shrink-0 mt-0.5" />
            {line}
          </li>
        ))}
      </ul>
      <ul className="space-y-2 mb-6">
        {CANNOT.map(line => (
          <li key={line} className="flex items-start gap-2.5 text-sm text-slate-500">
            <X size={16} className="text-slate-400 shrink-0 mt-0.5" />
            {line}
          </li>
        ))}
      </ul>

      <p className="text-sm text-amber-800 bg-amber-50 rounded-lg p-3 mb-6">
        Approve only if you have just added the Placemaker connector in Claude yourself.
      </p>

      <ConsentForm ticket={ticket} />
    </Card>
  )
}
