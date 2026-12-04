import { NextResponse } from 'next/server'
import { connectorBase } from '@/lib/connector/base'
import { authorizationServerMetadata } from '@/lib/connector/oauth'

// The connector's sign-in addresses (RFC 8414): where Claude registers, sends
// the person to approve, and exchanges the result for tokens.
export function GET(request: Request) {
  return NextResponse.json(authorizationServerMetadata(connectorBase(request)), {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  })
}
