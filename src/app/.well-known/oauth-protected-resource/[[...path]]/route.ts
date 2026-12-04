import { NextResponse } from 'next/server'
import { connectorBase } from '@/lib/connector/base'
import { protectedResourceMetadata } from '@/lib/connector/oauth'

// Where Claude starts when the connector answers 401: which server signs
// people in for /api/mcp (RFC 9728). Clients ask for it with or without the
// resource's path on the end, so both are answered.
export function GET(request: Request) {
  return NextResponse.json(protectedResourceMetadata(connectorBase(request)), {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  })
}
