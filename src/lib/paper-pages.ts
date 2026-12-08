// Turns the files a team picks — scanned PDFs, photos of completed paper
// forms — into one JPEG per page, sized for the reader (response-reader.ts).
// Browser only. Nothing is uploaded or stored from here: each page is sent to
// be read, and only the answers the team then saves are kept.

export interface ScannedPage {
  /** "scans.pdf, page 3", or a photo's file name. */
  label: string
  /** Which picked file it came from, so a file's pages can be removed together. */
  source: number
  blob: Blob
  /** Object URL for showing the page; release with `releasePages`. */
  url: string
}

export const MAX_PAGES = 150
export const ACCEPTED_FILES = 'image/jpeg,image/png,image/webp,application/pdf'

// About 200 dpi for A4: small handwriting stays legible, and it is within
// what the reader sees at full resolution.
const LONG_EDGE = 2400
// The read route takes 4,000,000 characters of base64, a third longer than the bytes.
const MAX_BYTES = 2_800_000
const QUALITIES = [0.85, 0.7, 0.55]

/** A file that could not be turned into pages; the message is shown as it is. */
export class PageFileError extends Error {}

async function pdfjs() {
  const lib = await import('pdfjs-dist')
  if (!lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  }
  return lib
}

function blankCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is not available in this browser')
  // JPEG has no transparency: without this a see-through PNG turns black.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  return { canvas, context }
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Could not encode the page'))), 'image/jpeg', quality))

/** The page as a JPEG small enough to send: lower quality first, then fewer pixels. */
async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  let blob = await toJpeg(canvas, QUALITIES[0])
  for (let i = 1; i < QUALITIES.length && blob.size > MAX_BYTES; i++) blob = await toJpeg(canvas, QUALITIES[i])
  let source = canvas
  while (blob.size > MAX_BYTES && Math.max(source.width, source.height) > 800) {
    const smaller = blankCanvas(source.width * 0.75, source.height * 0.75)
    smaller.context.drawImage(source, 0, 0, smaller.canvas.width, smaller.canvas.height)
    source = smaller.canvas
    blob = await toJpeg(source, QUALITIES[QUALITIES.length - 1])
  }
  return blob
}

const scanned = (label: string, source: number, blob: Blob): ScannedPage => ({ label, source, blob, url: URL.createObjectURL(blob) })

async function photoPage(file: File, source: number): Promise<ScannedPage> {
  let bitmap: ImageBitmap
  try {
    // A phone photo is stored sideways with a note of which way up it goes.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new PageFileError(`Could not open ${file.name}`)
  }
  const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height))
  const { canvas, context } = blankCanvas(bitmap.width * scale, bitmap.height * scale)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return scanned(file.name, source, await encode(canvas))
}

async function pdfPages(file: File, source: number, room: number, onPage: () => void): Promise<ScannedPage[]> {
  const lib = await pdfjs()
  const bytes = await file.arrayBuffer()
  let doc
  try {
    // pdf.js transfers its buffer to the worker, so give it a copy.
    doc = await lib.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise
  } catch {
    // Includes a PDF that needs a password.
    throw new PageFileError(`Could not open ${file.name}`)
  }
  const pages: ScannedPage[] = []
  try {
    if (doc.numPages > room) throw new PageFileError(`Read up to ${MAX_PAGES} pages at a time`)
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: LONG_EDGE / Math.max(base.width, base.height) })
      const { canvas, context } = blankCanvas(viewport.width, viewport.height)
      await page.render({ canvas, canvasContext: context, viewport, background: '#ffffff' }).promise
      page.cleanup()
      pages.push(scanned(doc.numPages === 1 ? file.name : `${file.name}, page ${n}`, source, await encode(canvas)))
      onPage()
    }
  } catch (error) {
    releasePages(pages)
    throw error instanceof PageFileError ? error : new PageFileError(`Could not open ${file.name}`)
  } finally {
    void doc.loadingTask.destroy()
  }
  return pages
}

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

/**
 * The pages of the picked files, in file-name order (a scanner's
 * "scan_2.pdf" before "scan_10.pdf"). `room` is how many more pages may be
 * added; `firstSource` numbers the first file. Throws a `PageFileError`
 * naming the file that could not be opened — HEIC photos, TIFFs and
 * password-protected PDFs among them — and keeps nothing from that pick.
 */
export async function pagesFromFiles(
  files: File[], room: number, firstSource: number, onPage: (prepared: number) => void = () => {},
): Promise<ScannedPage[]> {
  const ordered = files.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
  const pages: ScannedPage[] = []
  let prepared = 0
  const tick = () => onPage(++prepared)
  try {
    for (let i = 0; i < ordered.length; i++) {
      const left = room - pages.length
      if (left <= 0) throw new PageFileError(`Read up to ${MAX_PAGES} pages at a time`)
      const file = ordered[i]
      if (isPdf(file)) {
        const added = await pdfPages(file, firstSource + i, left, tick)
        for (const page of added) pages.push(page)
      } else {
        pages.push(await photoPage(file, firstSource + i))
        tick()
      }
    }
  } catch (error) {
    releasePages(pages)
    throw error
  }
  return pages
}

export function releasePages(pages: ScannedPage[]) {
  for (const page of pages) URL.revokeObjectURL(page.url)
}

/** The page as the read route takes it. */
export function pageBase64(page: ScannedPage): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('Could not read the page'))
    reader.readAsDataURL(page.blob)
  })
}
