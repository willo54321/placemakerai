/**
 * The client logo on a project (`Project.logoUrl`): shown on the dashboard and
 * placed on the documents the team sends on (meeting brief PDF, SCI cover).
 *
 * Whatever is uploaded is redrawn in the browser as a small PNG with its empty
 * margins trimmed, so every consumer — an <img>, pdf-lib, the Word writer —
 * handles one format, and an SVG never reaches storage as a script-capable file.
 */

/** The stored PNG fits inside this box (pixels); about 3x its largest printed size. */
const MAX_W = 800
const MAX_H = 400

/** Ceiling for the fetched PNG, and for the no-Blob data-URL fallback (base64 of it). */
const MAX_LOGO_BYTES = 1_500_000
const MAX_DATA_URL_LENGTH = 2_100_000

const DATA_URL_PREFIX = 'data:image/png;base64,'

/**
 * A logoUrl must be something our own upload produced for this project: a
 * Vercel Blob PNG under logos/{projectId}/, or the local-dev data-URL fallback.
 * The server fetches this URL when it builds a document, so nothing else is
 * ever stored.
 */
export function isAllowedLogoUrl(url: string, projectId: string): boolean {
  if (url.startsWith('data:')) {
    return url.startsWith(DATA_URL_PREFIX) && url.length <= MAX_DATA_URL_LENGTH
  }
  try {
    const parsed = new URL(url)
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'blob.vercel-storage.com' || parsed.hostname.endsWith('.blob.vercel-storage.com')) &&
      parsed.pathname.startsWith(`/logos/${projectId}/`) &&
      parsed.pathname.endsWith('.png')
    )
  } catch {
    return false
  }
}

/** Pixel size of a PNG, or null when the bytes aren't one. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 24 || SIGNATURE.some((b, i) => bytes[i] !== b)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  return width > 0 && height > 0 ? { width, height } : null
}

/** Scale a logo to fit a box, keeping its proportions. Never enlarges past the box. */
export function fitLogo(width: number, height: number, maxW: number, maxH: number): { width: number; height: number } {
  const scale = Math.min(maxW / width, maxH / height)
  return { width: width * scale, height: height * scale }
}

/**
 * The logo's PNG bytes, for placing in a document. Null when there is no logo
 * or it can't be read — a document is never held up by its logo.
 */
export async function loadLogoPng(
  logoUrl: string | null | undefined,
  projectId: string
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (!logoUrl || !isAllowedLogoUrl(logoUrl, projectId)) return null
  try {
    let bytes: Uint8Array
    if (logoUrl.startsWith(DATA_URL_PREFIX)) {
      const binary = atob(logoUrl.slice(DATA_URL_PREFIX.length))
      bytes = Uint8Array.from(binary, c => c.charCodeAt(0))
    } else {
      const res = await fetch(logoUrl, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) return null
      bytes = new Uint8Array(await res.arrayBuffer())
    }
    if (bytes.length > MAX_LOGO_BYTES) return null
    const size = pngSize(bytes)
    return size ? { bytes, ...size } : null
  } catch {
    return null
  }
}

/** Bounding box of the artwork: everything that isn't empty margin. */
function contentBox(data: Uint8ClampedArray, width: number, height: number) {
  const alphaAt = (x: number, y: number) => data[(y * width + x) * 4 + 3]
  // A file with see-through corners is trimmed by transparency alone, so white
  // artwork survives; an opaque one (a JPEG on white) is trimmed by its white.
  const seeThrough = [alphaAt(0, 0), alphaAt(width - 1, 0), alphaAt(0, height - 1), alphaAt(width - 1, height - 1)].some(a => a < 250)
  let left = width, top = height, right = -1, bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const empty = seeThrough
        ? data[i + 3] < 8
        : data[i] > 244 && data[i + 1] > 244 && data[i + 2] > 244
      if (empty) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  if (right < left || bottom < top) return null
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * Browser only: an SVG made ready to draw, or null to draw the file as it is.
 *
 * Chrome and Safari will not give back the pixels of a canvas once an SVG
 * holding a <foreignObject> has been drawn on it, and a logo saved from
 * Illustrator with its editing data holds one (a stub inside a <switch>, never
 * drawn). They are taken out, which leaves a <switch> to draw its next child.
 * An SVG with no stated size is given its viewBox's, because some browsers
 * report such an image as 0 x 0.
 */
function drawableSvg(source: string): string | null {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = doc.documentElement
  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null

  for (const el of Array.from(doc.getElementsByTagNameNS(SVG_NS, 'foreignObject'))) el.remove()

  const stated = (name: string) => {
    const value = root.getAttribute(name)?.trim()
    return !!value && !value.endsWith('%')
  }
  if (!stated('width') && !stated('height')) {
    const viewBox = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
    if (viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0) {
      root.setAttribute('width', String(viewBox[2]))
      root.setAttribute('height', String(viewBox[3]))
    }
  }
  return new XMLSerializer().serializeToString(root)
}

/**
 * Browser only: redraw an uploaded logo (PNG, JPEG, WebP or SVG) as a trimmed
 * PNG no larger than the stored box. Throws with a message fit to show the user.
 */
export async function prepareLogo(file: File): Promise<Blob> {
  const unreadable = new Error('That file could not be read as an image. Try a PNG or JPG of the logo.')
  const vector = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
  let source: Blob = file
  if (vector) {
    const text = await file.text().catch(() => null)
    const drawable = text === null ? null : drawableSvg(text)
    if (drawable !== null) source = new Blob([drawable], { type: 'image/svg+xml' })
  }
  const objectUrl = URL.createObjectURL(source)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(unreadable)
      img.src = objectUrl
    })
    if (!img.naturalWidth || !img.naturalHeight) throw unreadable

    // Draw at up to twice the stored box so the trim works on full detail. A
    // vector is drawn at four times the box whatever size it states, so a small
    // SVG, or artwork with wide margins round it, still fills the stored box.
    const detail = vector ? 4 : 2
    const drawScale = Math.min(vector ? Infinity : 1, (MAX_W * detail) / img.naturalWidth, (MAX_H * detail) / img.naturalHeight)
    const full = document.createElement('canvas')
    full.width = Math.max(1, Math.round(img.naturalWidth * drawScale))
    full.height = Math.max(1, Math.round(img.naturalHeight * drawScale))
    const fullCtx = full.getContext('2d', { willReadFrequently: true })
    if (!fullCtx) throw unreadable
    fullCtx.drawImage(img, 0, 0, full.width, full.height)

    let pixels: ImageData
    try {
      pixels = fullCtx.getImageData(0, 0, full.width, full.height)
    } catch {
      // The browser is withholding the pixels: an SVG that draws another SVG it won't vouch for.
      throw unreadable
    }
    const box = contentBox(pixels.data, full.width, full.height)
    if (!box) throw new Error('That file came out blank. Try a PNG or JPG of the logo.')

    const outScale = Math.min(1, MAX_W / box.width, MAX_H / box.height)
    const out = document.createElement('canvas')
    out.width = Math.max(1, Math.round(box.width * outScale))
    out.height = Math.max(1, Math.round(box.height * outScale))
    const outCtx = out.getContext('2d')
    if (!outCtx) throw unreadable
    outCtx.imageSmoothingQuality = 'high'
    outCtx.drawImage(full, box.x, box.y, box.width, box.height, 0, 0, out.width, out.height)

    const blob = await new Promise<Blob | null>(resolve => out.toBlob(resolve, 'image/png'))
    if (!blob) throw unreadable
    if (blob.size > MAX_LOGO_BYTES) throw new Error('That logo is too detailed to store. Try a simpler version of the file.')
    return blob
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
