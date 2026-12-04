import PizZip from 'pizzip'

// A small WordprocessingML writer for generated reports: styled paragraphs,
// headings (feeding a real table of contents), lists, tables, images and
// native (editable) Word bar charts, with DM Sans embedded so the document
// looks the same on machines without it. Element order follows the
// ECMA-376 schema — Word rejects out-of-order elements as "unreadable".

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
const PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

export const PAGE = { w: 11906, h: 16838, margin: 1134 } // A4, 2cm margins (twips)
/** Padding around a logo on its white plate (points). */
export const IMAGE_PLATE_PAD = 8
export const CONTENT_W = PAGE.w - PAGE.margin * 2
const EMU_PER_TWIP = 635

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    // strip characters XML 1.0 forbids
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

export type RunStyle = { bold?: boolean; italic?: boolean; color?: string; size?: number; font?: string }
export type Run = string | ({ text: string } & RunStyle)

function rPr(s: RunStyle): string {
  const parts = [
    s.font && `<w:rFonts w:ascii="${s.font}" w:hAnsi="${s.font}" w:cs="${s.font}"/>`,
    s.bold && '<w:b/><w:bCs/>',
    s.italic && '<w:i/><w:iCs/>',
    s.color && `<w:color w:val="${s.color}"/>`,
    s.size && `<w:sz w:val="${s.size * 2}"/><w:szCs w:val="${s.size * 2}"/>`,
  ].filter(Boolean)
  return parts.length ? `<w:rPr>${parts.join('')}</w:rPr>` : ''
}

export function runs(content: Run | Run[], base: RunStyle = {}): string {
  const list = Array.isArray(content) ? content : [content]
  return list.map(r => {
    const { text, ...style } = typeof r === 'string' ? { text: r } : r
    const props = rPr({ ...base, ...style })
    // keep line breaks inside a run
    return text.split('\n').map((line, i) => `${i ? `<w:r>${props}<w:br/></w:r>` : ''}<w:r>${props}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>`).join('')
  }).join('')
}

export type ParaOpts = {
  style?: string
  align?: 'left' | 'center' | 'right'
  before?: number
  after?: number
  keepNext?: boolean
  pageBreakBefore?: boolean
  run?: RunStyle
  numId?: number
}

export function p(content: Run | Run[] = '', o: ParaOpts = {}): string {
  const pPr = [
    o.style && `<w:pStyle w:val="${o.style}"/>`,
    o.keepNext && '<w:keepNext/>',
    o.pageBreakBefore && '<w:pageBreakBefore/>',
    o.numId != null && `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${o.numId}"/></w:numPr>`,
    (o.before != null || o.after != null) && `<w:spacing${o.before != null ? ` w:before="${o.before}"` : ''}${o.after != null ? ` w:after="${o.after}"` : ''}/>`,
    o.align && `<w:jc w:val="${o.align === 'center' ? 'center' : o.align === 'right' ? 'right' : 'left'}"/>`,
  ].filter(Boolean).join('')
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs(content, o.run)}</w:p>`
}

export const h1 = (text: string, o: ParaOpts = {}) => p(text, { style: 'Heading1', ...o })
export const h2 = (text: string) => p(text, { style: 'Heading2' })
export const h3 = (text: string) => p(text, { style: 'Heading3' })
export const note = (text: string) => p(text, { style: 'Note' })
export const pageBreak = () => '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'

/** Draft AI prose: shown with a grey left rule so the team can see what to review. */
export const draft = (text: string) =>
  text.split(/\n{2,}/).map(t => t.trim()).filter(Boolean).map(t => p(t, { style: 'Draft' })).join('')

export type Cell = Run | Run[] | { content: Run | Run[]; bold?: boolean; color?: string; align?: 'left' | 'right' | 'center'; fill?: string }

export function table(widths: number[], header: string[] | null, rows: Cell[][], opts: { headerFill?: string; zebra?: boolean } = {}): string {
  const total = widths.reduce((a, b) => a + b, 0)
  const scale = CONTENT_W / total
  const tw = widths.map(w => Math.round(w * scale))
  const cell = (c: Cell, i: number, isHead: boolean, fill?: string) => {
    const obj = typeof c === 'object' && !Array.isArray(c) && 'content' in c ? c : { content: c as Run | Run[] }
    const shade = obj.fill ?? fill
    return `<w:tc><w:tcPr><w:tcW w:w="${tw[i]}" w:type="dxa"/>${shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : ''}<w:vAlign w:val="top"/></w:tcPr>` +
      p(obj.content, { style: isHead ? 'TableHead' : 'TableText', align: obj.align, run: { bold: obj.bold, color: obj.color } }) + '</w:tc>'
  }
  const head = header
    ? `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${header.map((h, i) => cell(h, i, true, opts.headerFill ?? 'EEF4F0')).join('')}</w:tr>`
    : ''
  const body = rows.map((r, ri) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => cell(c, i, false, opts.zebra && ri % 2 ? 'F7FAF8' : undefined)).join('')}</w:tr>`).join('')
  return `<w:tbl><w:tblPr><w:tblW w:w="${CONTENT_W}" w:type="dxa"/><w:tblBorders>` +
    `<w:top w:val="single" w:sz="4" w:color="D5E2D9"/><w:bottom w:val="single" w:sz="4" w:color="D5E2D9"/>` +
    `<w:insideH w:val="single" w:sz="4" w:color="D5E2D9"/></w:tblBorders><w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${tw.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${head}${body}</w:tbl>` + p('', { after: 60 })
}

// ---- charts -------------------------------------------------------------------

export type ChartSeries = { name: string; values: number[]; color: string; pointColors?: string[] }
export type ChartSpec = {
  categories: string[]
  series: ChartSeries[]
  direction: 'bar' | 'column'
  stacked?: boolean
  legend?: boolean
  /** Height in twips; defaults from the number of categories. */
  height?: number
}

function chartXml(c: ChartSpec): string {
  const txt = (size: number, color = '3F4F46') =>
    `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="DM Sans"/><a:cs typeface="DM Sans"/></a:defRPr></a:pPr><a:endParaRPr lang="en-GB"/></a:p></c:txPr>`
  const line = (color: string | null) => (color ? `<c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:ln></c:spPr>` : '<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>')
  const strLit = (vals: string[]) => `<c:strLit><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strLit>`
  const numLit = (vals: number[]) => `<c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numLit>`
  const fill = (color: string) => `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr>`
  const labels = c.stacked
    ? `<c:dLbls><c:delete val="1"/></c:dLbls>`
    : `<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txt(900, '0B2818')}<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
  const ser = c.series.map((s, i) =>
    `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.name)}</c:v></c:tx>${fill(s.color)}<c:invertIfNegative val="0"/>` +
    (s.pointColors ?? []).map((pc, j) => `<c:dPt><c:idx val="${j}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/>${fill(pc)}</c:dPt>`).join('') +
    labels + `<c:cat>${strLit(c.categories)}</c:cat><c:val>${numLit(s.values)}</c:val></c:ser>`).join('')
  const horizontal = c.direction === 'bar'
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="${C}" xmlns:a="${A}" xmlns:r="${R}"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>` +
    `<c:barChart><c:barDir val="${horizontal ? 'bar' : 'col'}"/><c:grouping val="${c.stacked ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${ser}` +
    `<c:gapWidth val="${horizontal ? 55 : 70}"/>${c.stacked ? '<c:overlap val="100"/>' : ''}<c:axId val="500"/><c:axId val="501"/></c:barChart>` +
    `<c:catAx><c:axId val="500"/><c:scaling><c:orientation val="${horizontal ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'l' : 'b'}"/>` +
    `<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${line('C9D6CD')}${txt(900)}` +
    `<c:crossAx val="501"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
    `<c:valAx><c:axId val="501"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${horizontal ? 1 : 0}"/><c:axPos val="${horizontal ? 't' : 'l'}"/>` +
    (horizontal ? '' : `<c:majorGridlines>${line('E8EEEA')}</c:majorGridlines>`) +
    `<c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${line(null)}${txt(800, '6B7A71')}` +
    `<c:crossAx val="500"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>` +
    `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>` +
    (c.legend ? `<c:legend><c:legendPos val="b"/><c:overlay val="0"/>${txt(900)}</c:legend>` : '') +
    `<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txt(900)}</c:chartSpace>`
}

// ---- document ---------------------------------------------------------------

type Font = { name: string; regular: Uint8Array; bold?: Uint8Array }

export class DocxBuilder {
  private body: string[] = []
  private charts: string[] = []
  private images: Uint8Array[] = []
  private lists = 0
  private drawingId = 1
  private tocEntries: Array<{ level: 1 | 2; text: string; anchor: string }> = []
  footerText = ''

  /** A heading that also appears, as a link, in the table of contents. */
  heading(level: 1 | 2, text: string): string {
    const anchor = `_Toc${this.tocEntries.length + 1}`
    this.tocEntries.push({ level, text, anchor })
    const id = this.tocEntries.length
    return `<w:p><w:pPr><w:pStyle w:val="Heading${level}"/></w:pPr><w:bookmarkStart w:id="${id}" w:name="${anchor}"/>${runs(text)}<w:bookmarkEnd w:id="${id}"/></w:p>`
  }
  h1(text: string) { return this.heading(1, text) }
  h2(text: string) { return this.heading(2, text) }

  add(...xml: string[]) { this.body.push(...xml) }

  /** A fresh numbered (or bulleted) list; returns the numId to pass to p(). */
  list(kind: 'bullet' | 'number'): number {
    this.lists++
    return kind === 'bullet' ? 1 : 100 + this.lists
  }

  bullets(items: Array<Run | Run[]>) {
    for (const i of items) this.add(p(i, { style: 'ListBullet', numId: 1 }))
  }

  numbered(items: Array<Run | Run[]>) {
    const id = this.list('number')
    for (const i of items) this.add(p(i, { style: 'ListBullet', numId: id }))
  }

  chart(spec: ChartSpec): string {
    this.charts.push(chartXml(spec))
    const n = this.charts.length
    const per = spec.direction === 'bar' ? 330 * Math.max(1, spec.series.length > 1 && !spec.stacked ? spec.series.length : 1) : 0
    const height = spec.height ?? (spec.direction === 'bar' ? Math.min(7200, 700 + spec.categories.length * per + (spec.legend ? 400 : 0)) : 3600)
    const id = this.drawingId++
    return `<w:p><w:pPr><w:keepLines/><w:spacing w:before="60" w:after="200"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
      `<wp:extent cx="${CONTENT_W * EMU_PER_TWIP}" cy="${height * EMU_PER_TWIP}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
      `<wp:docPr id="${id}" name="Chart ${id}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="${A}"><a:graphicData uri="${C}">` +
      `<c:chart xmlns:c="${C}" xmlns:r="${R}" r:id="rIdChart${n}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  }

  /** An inline PNG; size in points. Returns run XML (place inside a paragraph). */
  imageRun(png: Uint8Array, wPt: number, hPt: number): string {
    this.images.push(png)
    const n = this.images.length
    const id = this.drawingId++
    const cx = Math.round(wPt * 12700), cy = Math.round(hPt * 12700)
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
      `<wp:docPr id="${id}" name="Image ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${A}" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
      `<a:graphic xmlns:a="${A}"><a:graphicData uri="${PIC}"><pic:pic xmlns:pic="${PIC}"><pic:nvPicPr><pic:cNvPr id="0" name="image${n}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="rIdImg${n}" xmlns:r="${R}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  }

  /**
   * An image on a white plate, for placing a logo on a coloured background: a
   * one-cell table whose padding is the plate's margin, so it renders the same
   * in Word, Pages and Google Docs. Sizes in points; `before` is the space
   * above in twips. Returns block XML; the caller's next paragraph sets the gap below.
   */
  imagePlate(png: Uint8Array, wPt: number, hPt: number, o: { before?: number } = {}): string {
    const pad = IMAGE_PLATE_PAD * 20
    const w = Math.round(wPt * 20) + pad * 2
    // A table has no space-before of its own, so an empty exact-height line carries it.
    const spacer = o.before ? `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${o.before}" w:lineRule="exact"/></w:pPr></w:p>` : ''
    return spacer +
      `<w:tbl><w:tblPr><w:tblW w:w="${w}" w:type="dxa"/><w:tblInd w:w="0" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
      `<w:tblCellMar><w:top w:w="${pad}" w:type="dxa"/><w:left w:w="${pad}" w:type="dxa"/><w:bottom w:w="${pad}" w:type="dxa"/><w:right w:w="${pad}" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid><w:gridCol w:w="${w}"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>` +
      `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/><w:vAlign w:val="center"/></w:tcPr>` +
      // the tiny paragraph-mark font keeps the line the height of the image
      `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr>${this.imageRun(png, wPt, hPt)}</w:p>` +
      `</w:tc></w:tr></w:tbl>`
  }

  /** Ends the cover section (full-bleed, no footer); later content uses normal margins. */
  endCoverSection() {
    this.add(`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:sectPr>` +
      `<w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}"/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/>` +
      `<w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr></w:pPr></w:p>`)
  }

  /**
   * Table of contents. The entries are written in (as links to each heading)
   * so the contents shows without Word's "update fields" prompt; they sit
   * inside a real TOC field, so Update Field adds page numbers.
   */
  toc(title = 'Contents') {
    this.add(p(title, { style: 'TOCHeading' }), '%%TOC%%')
  }

  private tocXml(): string {
    if (!this.tocEntries.length) return ''
    const begin = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`
    const end = `<w:r><w:fldChar w:fldCharType="end"/></w:r>`
    return this.tocEntries.map((e, i) =>
      `<w:p><w:pPr><w:pStyle w:val="TOC${e.level}"/></w:pPr>${i === 0 ? begin : ''}` +
      `<w:hyperlink w:anchor="${e.anchor}" w:history="1">${runs(e.text)}</w:hyperlink>${i === this.tocEntries.length - 1 ? end : ''}</w:p>`).join('') +
      p('Right-click the contents and choose Update Field to add page numbers.', { style: 'Note', before: 200 })
  }

  build(meta: { title: string; fonts?: Font[] }): Buffer {
    const zip = new PizZip()
    const fonts = meta.fonts ?? []
    const fontKey = (i: number, b: number) => `{${['6F2D1A0C', '4B7E', '4C2A', '9A3F', `0000000000${i}${b}`].join('-')}}`

    zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Default Extension="png" ContentType="image/png"/><Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>` +
      `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
      `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
      `<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>` +
      `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>` +
      `<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>` +
      `<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>` +
      `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
      this.charts.map((_, i) => `<Override PartName="/word/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('') +
      `</Types>`)

    zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`)

    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
    zip.file('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${esc(meta.title)}</dc:title><dc:creator>PlaceMaker AI</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`)

    zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rIdStyles" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rIdSettings" Type="${REL}/settings" Target="settings.xml"/>` +
      `<Relationship Id="rIdNumbering" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="rIdFonts" Type="${REL}/fontTable" Target="fontTable.xml"/>` +
      `<Relationship Id="rIdFooter1" Type="${REL}/footer" Target="footer1.xml"/>` +
      this.charts.map((_, i) => `<Relationship Id="rIdChart${i + 1}" Type="${REL}/chart" Target="charts/chart${i + 1}.xml"/>`).join('') +
      this.images.map((_, i) => `<Relationship Id="rIdImg${i + 1}" Type="${REL}/image" Target="media/image${i + 1}.png"/>`).join('') +
      `</Relationships>`)

    this.charts.forEach((xml, i) => zip.file(`word/charts/chart${i + 1}.xml`, xml))
    this.images.forEach((png, i) => zip.file(`word/media/image${i + 1}.png`, png))

    // embedded, obfuscated fonts (ECMA-376 §17.8.1)
    const fontRels: string[] = []
    const fontEntries = fonts.map((f, i) => {
      const parts: string[] = []
      const embed = (bytes: Uint8Array, kind: 'Regular' | 'Bold', b: number) => {
        const key = fontKey(i, b)
        const rid = `rIdFont${i}${b}`
        zip.file(`word/fonts/font${i}${b}.odttf`, obfuscate(bytes, key))
        fontRels.push(`<Relationship Id="${rid}" Type="${REL}/font" Target="fonts/font${i}${b}.odttf"/>`)
        parts.push(`<w:embed${kind} r:id="${rid}" w:fontKey="${key}"/>`)
      }
      embed(f.regular, 'Regular', 0)
      if (f.bold) embed(f.bold, 'Bold', 1)
      return `<w:font w:name="${f.name}"><w:charset w:val="00"/><w:family w:val="swiss"/><w:pitch w:val="variable"/>${parts.join('')}</w:font>`
    })
    zip.file('word/fontTable.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:fonts xmlns:w="${W}" xmlns:r="${R}">${fontEntries.join('')}</w:fonts>`)
    if (fontRels.length) zip.file('word/_rels/fontTable.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${fontRels.join('')}</Relationships>`)

    zip.file('word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="${W}">` +
      `${fonts.length ? '<w:embedTrueTypeFonts/>' : ''}<w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>` +
      `<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`)

    zip.file('word/styles.xml', STYLES)
    zip.file('word/numbering.xml', numberingXml(this.lists))

    zip.file('word/footer1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="${W}" xmlns:r="${R}"><w:p><w:pPr><w:pStyle w:val="Footer"/>` +
      `<w:tabs><w:tab w:val="right" w:pos="${CONTENT_W}"/></w:tabs></w:pPr>${runs(this.footerText)}<w:r><w:tab/></w:r>` +
      `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`)

    const finalSect = `<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter1"/><w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}"/>` +
      `<w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin}" w:left="${PAGE.margin}" w:header="567" w:footer="567" w:gutter="0"/>` +
      `<w:pgNumType w:start="2"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>`
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}" xmlns:c="${C}"><w:body>${this.body.join('').replace('%%TOC%%', this.tocXml())}${finalSect}</w:body></w:document>`)

    return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' })
  }
}

function obfuscate(font: Uint8Array, key: string): Uint8Array {
  const hex = key.replace(/[{}-]/g, '')
  const bytes = (hex.match(/../g) ?? []).map(h => parseInt(h, 16)).reverse()
  const out = new Uint8Array(font)
  for (let i = 0; i < 32 && i < out.length; i++) out[i] = out[i] ^ bytes[i % 16]
  return out
}

function numberingXml(lists: number): string {
  const lvl = (fmt: 'bullet' | 'decimal') =>
    `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${fmt === 'bullet' ? '•' : '%1.'}"/><w:lvlJc w:val="left"/>` +
    `<w:pPr><w:ind w:left="360" w:hanging="300"/></w:pPr>${fmt === 'bullet' ? '<w:rPr><w:color w:val="306339"/></w:rPr>' : '<w:rPr><w:color w:val="6B7A71"/></w:rPr>'}</w:lvl>`
  const nums = Array.from({ length: lists }, (_, i) =>
    `<w:num w:numId="${101 + i}"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="${W}">` +
    `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${lvl('bullet')}</w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="singleLevel"/>${lvl('decimal')}</w:abstractNum>` +
    `<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>${nums}</w:numbering>`
}

const font = (size: number, color: string, extra = '') =>
  `<w:rPr><w:rFonts w:ascii="DM Sans" w:hAnsi="DM Sans" w:cs="DM Sans"/>${extra}<w:color w:val="${color}"/><w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/></w:rPr>`

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${W}">` +
  `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="DM Sans" w:hAnsi="DM Sans" w:eastAsia="DM Sans" w:cs="DM Sans"/><w:color w:val="3F4F46"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>` +
  `<w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:keepNext/><w:keepLines/><w:pageBreakBefore/><w:spacing w:before="0" w:after="240"/><w:outlineLvl w:val="0"/></w:pPr>${font(22, '306339', '<w:b/><w:bCs/>')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr>${font(13.5, '0B2818', '<w:b/><w:bCs/>')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr>${font(11, '0B2818', '<w:b/><w:bCs/>')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="Note"><w:name w:val="Note"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="100"/></w:pPr>${font(9, '6B7A71')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="Draft"><w:name w:val="AI draft"/><w:basedOn w:val="Normal"/>` +
  `<w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="4ADE80"/></w:pBdr><w:ind w:left="200"/></w:pPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="80"/></w:pPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr>${font(9.5, '3F4F46')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="TableHead"><w:name w:val="Table Head"/><w:basedOn w:val="TableText"/>${font(9, '0B2818', '<w:b/><w:bCs/>')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr>${font(22, '306339', '<w:b/><w:bCs/>')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="TOC1"><w:name w:val="toc 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${CONTENT_W}"/></w:tabs><w:spacing w:before="120" w:after="60"/></w:pPr>${font(11, '0B2818', '<w:b/><w:bCs/>')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="TOC2"><w:name w:val="toc 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${CONTENT_W}"/></w:tabs><w:spacing w:after="40"/><w:ind w:left="300"/></w:pPr>${font(10, '3F4F46')}</w:style>` +
  `<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/></w:pPr>${font(8, '6B7A71')}</w:style>` +
  `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="306339"/><w:u w:val="single"/></w:rPr></w:style>` +
  `</w:styles>`
