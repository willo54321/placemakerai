import { NextResponse } from 'next/server'
import { authorizeSuperAdmin } from '@/lib/api-auth'
import { logAudit } from '@/lib/audit'
import { revokeGrant } from '@/lib/connector/grants'

/** Disconnect: every token issued under this approval stops working at once. */
export async function DELETE(_request: Request, props: { params: Promise<{ grantId: string }> }) {
  const denied = await authorizeSuperAdmin()
  if (denied) return denied

  const { grantId } = await props.params
  if (!(await revokeGrant(grantId))) {
    return NextResponse.json({ error: 'That connection has already been disconnected.' }, { status: 404 })
  }
  await logAudit({ action: 'connector.revoke', targetType: 'connectorGrant', targetId: grantId })
  return NextResponse.json({ success: true })
}
