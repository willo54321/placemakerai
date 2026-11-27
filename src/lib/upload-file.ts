import { upload } from '@vercel/blob/client'

/**
 * Single way to get a file into storage from the browser.
 *
 * Uploads go straight from the browser to Vercel Blob via a short-lived token
 * (`/api/upload/token`), which is what makes a real masterplan image possible:
 * a serverless request body is capped at 4.5MB, so the older route through
 * /api/upload could never carry one however generous the UI claimed to be.
 *
 * Where Blob isn't configured — a dev machine without BLOB_READ_WRITE_TOKEN —
 * it falls back to /api/upload, which inlines the file as a base64 data URL.
 * That path is deliberately limited to FALLBACK_MAX_BYTES and says so, because
 * a data URL is stored in the database column and re-served to every visitor.
 */

/** Ceiling for a direct-to-Blob upload. Mirrored in api/upload/token. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024

/** Ceiling for the no-Blob fallback, below the 4.5MB serverless body limit. */
export const FALLBACK_MAX_BYTES = 4 * 1024 * 1024

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  return `${Math.round(bytes / 1024)}KB`
}

let configuredProbe: Promise<boolean> | null = null

/** Cached once per page: whether direct-to-Blob uploads are available. */
function blobConfigured(): Promise<boolean> {
  configuredProbe ??= fetch('/api/upload/token', { method: 'GET' })
    .then(res => (res.ok ? res.json() : { configured: false }))
    .then(body => Boolean(body?.configured))
    .catch(() => false)
  return configuredProbe
}

/** Strip anything awkward from a filename without losing its extension. */
function safeName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9.-]/g, '_').replace(/_{2,}/g, '_')
  return cleaned.slice(-120) || 'upload'
}

async function uploadViaServer(file: File): Promise<string> {
  const formData = new FormData()
  formData.append('file', file)
  const res = await fetch('/api/upload', { method: 'POST', body: formData })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'Upload failed')
  return body.url as string
}

/**
 * Upload an image and return its URL. `name` is used for the stored filename
 * only. Throws with a message fit to show the user.
 */
export async function uploadImage(
  fileOrBlob: File | Blob,
  name: string,
  folder = 'overlays'
): Promise<string> {
  const type = fileOrBlob.type || 'image/png'
  const file =
    fileOrBlob instanceof File && fileOrBlob.name
      ? fileOrBlob
      : new File([fileOrBlob], name, { type })

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `${name} is ${formatBytes(file.size)}. The maximum is ${formatBytes(MAX_UPLOAD_BYTES)}.`
    )
  }

  if (await blobConfigured()) {
    const result = await upload(`${folder}/${safeName(name)}`, file, {
      access: 'public',
      handleUploadUrl: '/api/upload/token',
      contentType: type,
    })
    return result.url
  }

  if (file.size > FALLBACK_MAX_BYTES) {
    throw new Error(
      `${name} is ${formatBytes(file.size)}. Uploads are limited to ` +
        `${formatBytes(FALLBACK_MAX_BYTES)} until Blob storage is configured ` +
        `(set BLOB_READ_WRITE_TOKEN).`
    )
  }
  return uploadViaServer(file)
}
