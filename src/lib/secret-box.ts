import crypto from 'crypto'

// Encryption for third-party credentials we have to keep and use later (a
// connected mailbox's IMAP password). AES-256-GCM under a key derived from
// MAILBOX_ENCRYPTION_KEY, which lives only in the server environment — a
// database dump on its own doesn't reveal the passwords. Sealed values are
// "v1.<iv>.<tag>.<ciphertext>" (base64url), so the scheme can change later.

const VERSION = 'v1'

/** Whether credentials can be stored at all — features that need it stay off without the key. */
export function secretBoxEnabled(): boolean {
  return Boolean(process.env.MAILBOX_ENCRYPTION_KEY?.trim())
}

function key(): Buffer {
  const secret = process.env.MAILBOX_ENCRYPTION_KEY?.trim()
  if (!secret) throw new Error('MAILBOX_ENCRYPTION_KEY is not set')
  return Buffer.from(crypto.hkdfSync('sha256', secret, 'placemaker', 'mailbox-credentials', 32))
}

export function sealSecret(plain: string): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return [VERSION, iv, cipher.getAuthTag(), data]
    .map(part => (typeof part === 'string' ? part : part.toString('base64url')))
    .join('.')
}

/** Throws when the value was tampered with or sealed under a different key. */
export function openSecret(sealed: string): string {
  const [version, iv, tag, data] = sealed.split('.')
  if (version !== VERSION || !iv || !tag || data === undefined) throw new Error('Unreadable secret')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
}
