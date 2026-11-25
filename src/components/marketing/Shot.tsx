/** A framed product screenshot, optionally in browser chrome with a URL. */
export default function Shot({
  src,
  alt,
  width,
  height,
  url,
}: {
  src: string
  alt: string
  width: number
  height: number
  url?: string
}) {
  return (
    <div className="mkt-frame mkt-frame--browser">
      {url && (
        <div className="mkt-frame__bar">
          <span className="mkt-frame__dot" />
          <span className="mkt-frame__dot" />
          <span className="mkt-frame__dot" />
          <span className="mkt-frame__url">{url}</span>
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={width} height={height} loading="lazy" />
    </div>
  )
}
