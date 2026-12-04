import { NextResponse } from 'next/server'
import { authorizeSuperAdmin } from '@/lib/api-auth'
import { connectorBase } from '@/lib/connector/base'
import { listActiveGrants } from '@/lib/connector/grants'
import { MCP_PATH } from '@/lib/connector/oauth'

/** The Claude connector page: the address to give Claude, and what is connected now. */
export async function GET(request: Request) {
  const denied = await authorizeSuperAdmin()
  if (denied) return denied

  return NextResponse.json({
    url: connectorBase(request) + MCP_PATH,
    connections: await listActiveGrants(),
  })
}
