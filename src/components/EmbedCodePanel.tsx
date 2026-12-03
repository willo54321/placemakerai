'use client'

import { useRef, useState } from 'react'
import { Check, Copy, ExternalLink } from 'lucide-react'

/**
 * One row of the embed list: what the piece is, whether it is live, and the
 * iframe snippet to paste into the client's own site.
 *
 * Every embeddable surface renders through this, so an admin meets the same
 * control wherever they are rather than a snippet here, a bare link there and
 * nothing at all somewhere else.
 */
export function EmbedCodePanel({
  title,
  description,
  url,
  height,
  enabled,
  disabledHint,
  allow,
  dataTour,
}: {
  title: string
  description?: string
  /** Full public URL of the embeddable page. */
  url: string
  /** Suggested iframe height in px. */
  height: number
  enabled: boolean
  /** Why it isn't available, and what to do about it. */
  disabledHint?: string
  /** Permissions the embedded page needs, e.g. "geolocation" for the map. */
  allow?: string
  /** Marker for the How To walkthroughs to point at. */
  dataTour?: string
}) {
  const [copied, setCopied] = useState<boolean>(false)
  const [copyFailed, setCopyFailed] = useState<boolean>(false)
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const codeRef = useRef<HTMLElement>(null)

  const embedCode = [
    '<iframe',
    `  src="${url}"`,
    `  title="${title.replace(/"/g, '&quot;')}"`,
    '  width="100%"',
    `  height="${height}"`,
    '  loading="lazy"',
    ...(allow ? [`  allow="${allow}"`] : []),
    '  style="border: 1px solid #e5e7eb; border-radius: 8px;"',
    '></iframe>',
  ].join('\n')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(embedCode)
      setCopyFailed(false)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard access can be refused (permission, insecure context). Reveal
      // the snippet and select it so it can still be copied by hand.
      setCopyFailed(true)
      if (detailsRef.current) detailsRef.current.open = true
      const node = codeRef.current
      const selection = typeof window !== 'undefined' ? window.getSelection() : null
      if (node && selection) {
        const range = document.createRange()
        range.selectNodeContents(node)
        selection.removeAllRanges()
        selection.addRange(range)
      }
    }
  }

  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">{title}</h3>
          {description && <p className="text-sm text-slate-500 mt-0.5">{description}</p>}
        </div>
        {enabled ? (
          <div className="flex gap-2 flex-shrink-0">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary flex items-center gap-1.5 text-sm"
            >
              <ExternalLink size={14} aria-hidden="true" /> Preview
            </a>
            <button onClick={copy} data-tour={dataTour} className="btn-secondary flex items-center gap-1.5 text-sm">
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copied ? 'Copied!' : 'Copy embed code'}
            </button>
          </div>
        ) : (
          <p className="text-sm text-amber-600 flex-shrink-0">{disabledHint || 'Not available yet'}</p>
        )}
      </div>
      {enabled && (
        <>
          {copyFailed && (
            <p className="text-sm text-amber-600 mt-2" role="status">
              Couldn&apos;t copy to your clipboard — the code below is selected, copy it by hand.
            </p>
          )}
          <details ref={detailsRef} className="mt-3">
            <summary className="text-sm text-slate-600 cursor-pointer hover:underline">Show embed code</summary>
            <pre className="mt-2 bg-slate-900 text-slate-100 text-xs p-3 rounded-lg overflow-x-auto">
              <code ref={codeRef}>{embedCode}</code>
            </pre>
          </details>
        </>
      )}
    </div>
  )
}
