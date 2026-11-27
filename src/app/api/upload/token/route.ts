import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { getCurrentUser } from '@/lib/permissions'

// getServerSession (via getAuth) is not supported on edge.
export const runtime = 'nodejs'

/**
 * Mints short-lived tokens so the browser uploads straight to Vercel Blob.
 *
 * The browser-to-Blob route exists because a serverless request body is capped
 * at 4.5MB, so anything routed through /api/upload can never carry the plan
 * images and site photos this is actually used for. Uploading direct removes
 * that ceiling without the file ever passing through a function.
 *
 * GET reports whether Blob is configured at all, so the client can fall back to
 * /api/upload (small files, base64) on a dev machine with no token rather than
 * failing at the point of upload.
 */

/** Matches the client-side limit in lib/upload-file.ts. */
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024

// Raster formats a browser renders in an <img>. SVG is deliberately excluded:
// it can carry script, and nothing in the product needs a vector overlay.
const ALLOWED_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]

/** Upload rights: a project ADMIN somewhere, since blob storage is shared. */
async function assertCanUpload() {
  const session = await getAuth()
  if (!session?.user?.id) throw new Error('Unauthorized')
  const user = await getCurrentUser()
  const canUpload =
    user &&
    (user.systemRole === 'SUPER_ADMIN' ||
      user.projectAccess.some(access => access.role === 'ADMIN'))
  if (!canUpload) throw new Error('Project admin access required to upload files')
}

export async function GET() {
  const session = await getAuth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return NextResponse.json({
    configured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    maxBytes: MAX_UPLOAD_BYTES,
  })
}

export async function POST(request: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      { error: 'Blob storage is not configured' },
      { status: 503 }
    )
  }

  let body: HandleUploadBody
  try {
    body = (await request.json()) as HandleUploadBody
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => {
        await assertCanUpload()
        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          // Blob rejects a duplicate pathname unless told otherwise; a random
          // suffix also stops one upload overwriting another's file.
          addRandomSuffix: true,
        }
      },
    })
    return NextResponse.json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Upload failed'
    const status = message === 'Unauthorized' ? 401 : message.includes('admin') ? 403 : 400
    return NextResponse.json({ error: message }, { status })
  }
}
