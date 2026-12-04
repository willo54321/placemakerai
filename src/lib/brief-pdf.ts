import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import type { StakeholderBrief, BriefRef } from '@/lib/stakeholder-brief'
import { fitLogo, loadLogoPng } from '@/lib/project-logo'

// A PlaceMaker AI–branded PDF of a stakeholder meeting brief, built in the
// browser from the brief already on screen (no extra AI call). DM Sans and the
// brand green, as in the brochure; every point keeps its source dates.

const A4: [number, number] = [595.28, 841.89]
const M = 52 // side margin
const BOTTOM = 70 // space kept for the footer

const hex = (h: string): RGB => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const C = {
  green: hex('#306339'),
  bright: hex('#4ADE80'),
  ink: hex('#0B2818'),
  body: hex('#3F4F46'),
  muted: hex('#6B7A71'),
  rule: hex('#D5E2D9'),
  onGreen: hex('#D1E7D8'),
  white: rgb(1, 1, 1),
  amber: hex('#B45309'),
  done: hex('#15803D'),
}
const STATUS = { done: { label: 'Done', color: C.done }, outstanding: { label: 'Outstanding', color: C.amber }, unclear: { label: 'Unclear', color: C.muted } }

const PIN = 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0'

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtShort = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
// Distinct dates, oldest first; non-breaking spaces keep each date (and the group) on one line.
const refsText = (refs: BriefRef[]) => {
  const days = Array.from(new Set([...refs].sort((a, b) => a.date.localeCompare(b.date)).map(r => fmtShort(r.date).replace(/ /g, '\u00a0'))))
  return days.length ? `  (${days.join(',\u00a0')})` : ''
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/[ \t]+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next
      else { lines.push(line); line = word }
    }
    lines.push(line)
  }
  return lines
}

export async function briefPdf(brief: StakeholderBrief): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const load = (f: string) => fetch(`/fonts/${f}`).then(r => { if (!r.ok) throw new Error(`Font ${f} missing`); return r.arrayBuffer() })
  const [regular, medium, bold] = await Promise.all([
    load('DMSans-Regular.ttf').then(b => doc.embedFont(b, { subset: true })),
    load('DMSans-Medium.ttf').then(b => doc.embedFont(b, { subset: true })),
    load('DMSans-Bold.ttf').then(b => doc.embedFont(b, { subset: true })),
  ])
  const who = brief.stakeholder
  doc.setTitle(`Meeting brief: ${who.name}`)
  doc.setAuthor('PlaceMaker AI')
  doc.setCreator('PlaceMaker AI')

  const width = A4[0] - M * 2
  const pages: PDFPage[] = []
  let page!: PDFPage
  let y = 0

  const newPage = (first: boolean) => {
    page = doc.addPage(A4)
    pages.push(page)
    const bandH = first ? 86 : 40
    page.drawRectangle({ x: 0, y: A4[1] - bandH, width: A4[0], height: bandH, color: C.green })
    // logo, as on the brochure cover: bright-green pin + white wordmark
    const tile = first ? 26 : 18
    const lx = M, ly = A4[1] - (first ? 30 : 11) - tile
    const s = tile / 24
    page.drawSvgPath(PIN, { x: lx, y: ly + tile, scale: s, borderColor: C.bright, borderWidth: 2.4 * s })
    page.drawCircle({ x: lx + 12 * s, y: ly + tile - 10 * s, size: 3 * s, borderColor: C.bright, borderWidth: 2.4 * s })
    page.drawText('PlaceMaker AI', { x: lx + tile + 6, y: ly + tile / 2 - (first ? 6 : 4.5), size: first ? 16 : 12, font: bold, color: C.white })
    const label = 'Meeting brief'
    const ls = first ? 11 : 9.5
    page.drawText(label, { x: A4[0] - M - medium.widthOfTextAtSize(label, ls), y: ly + tile / 2 - ls / 2.6, size: ls, font: medium, color: C.onGreen })
    y = A4[1] - bandH - (first ? 34 : 30)
  }
  const need = (h: number) => { if (y - h < BOTTOM) newPage(false) }

  const para = (text: string, font: PDFFont, size: number, color: RGB, opts: { indent?: number; gap?: number; lead?: number; inset?: number } = {}) => {
    const indent = opts.indent ?? 0
    const lead = opts.lead ?? size * 1.45
    for (const line of wrap(text, font, size, width - indent - (opts.inset ?? 0))) {
      need(lead)
      page.drawText(line, { x: M + indent, y: y - size, size, font, color })
      y -= lead
    }
    y -= opts.gap ?? 0
  }

  // ---- title block ----
  newPage(true)
  // The client's logo sits top right; the name and role wrap clear of it.
  const logo = await loadLogoPng(brief.projectLogoUrl, brief.projectId)
  let inset = 0
  let logoBottom = y
  if (logo) {
    const fit = fitLogo(logo.width, logo.height, 120, 44)
    page.drawImage(await doc.embedPng(logo.bytes), { x: A4[0] - M - fit.width, y: y - fit.height, width: fit.width, height: fit.height })
    inset = fit.width + 20
    logoBottom = y - fit.height
    // A name with a word too long to sit beside the logo starts below it instead.
    if (who.name.split(/\s+/).some(w => bold.widthOfTextAtSize(w, 22) > width - inset)) {
      y = logoBottom - 12
      inset = 0
    }
  }
  para(who.name, bold, 22, C.ink, { lead: 27, inset })
  const sub = [who.role, who.organization].filter(Boolean).join(' · ')
  if (sub) para(sub, regular, 11, C.body, { lead: 16, inset })
  y = Math.min(y, logoBottom - 2)
  y -= 4
  para(`${brief.projectName} · prepared ${fmtDay(brief.generatedAt)} from ${brief.entriesRead} engagement log ${brief.entriesRead === 1 ? 'entry' : 'entries'}`, regular, 9, C.muted, { lead: 13 })
  y -= 14
  page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 0.8, color: C.rule })
  y -= 18

  // ---- overview ----
  para(brief.overview, regular, 11, C.ink, { lead: 16.5, gap: 10 })

  // ---- sections ----
  const section = (title: string) => {
    need(40)
    y -= 6
    page.drawText(title, { x: M, y: y - 11, size: 11, font: bold, color: C.green })
    y -= 22
  }
  const bullet = (text: string, refs: BriefRef[], marker?: { label: string; color: RGB }) => {
    // One fixed text column for status-marked items, so the text lines up.
    const indent = marker ? bold.widthOfTextAtSize('Outstanding', 8.5) + 12 : 14
    const lines = wrap(text + refsText(refs), regular, 10.5, width - indent)
    need(15.5 * Math.min(lines.length, 2))
    if (marker) page.drawText(marker.label, { x: M, y: y - 10, size: 8.5, font: bold, color: marker.color })
    else page.drawCircle({ x: M + 3, y: y - 6.5, size: 1.8, color: C.green })
    const refPart = refsText(refs).trim()
    lines.forEach((line, i) => {
      need(15.5)
      const last = i === lines.length - 1
      // source dates in muted grey at the end of the last line
      if (last && refPart && line.endsWith(refPart)) {
        const main = line.slice(0, line.length - refPart.length).trimEnd()
        page.drawText(main, { x: M + indent, y: y - 10.5, size: 10.5, font: regular, color: C.body })
        page.drawText(refPart, { x: M + indent + regular.widthOfTextAtSize(main + ' ', 10.5), y: y - 10.5, size: 9, font: regular, color: C.muted })
      } else {
        page.drawText(line, { x: M + indent, y: y - 10.5, size: 10.5, font: regular, color: C.body })
      }
      y -= 15.5
    })
    y -= 5
  }

  if (brief.raised.length) { section('What they’ve raised'); brief.raised.forEach(r => bullet(r.text, r.refs)) }
  if (brief.commitments.length) { section('What the team has promised'); brief.commitments.forEach(c => bullet(c.text, c.refs, STATUS[c.status])) }
  if (brief.openItems.length) { section('Still open'); brief.openItems.forEach(o => bullet(o.text, o.refs)) }

  // ---- footer on every page ----
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 46 }, end: { x: A4[0] - M, y: 46 }, thickness: 0.6, color: C.rule })
    const n = `${i + 1} / ${pages.length}`
    p.drawText(n, { x: A4[0] - M - regular.widthOfTextAtSize(n, 8), y: 32, size: 8, font: regular, color: C.muted })
  })

  return doc.save()
}

export async function downloadBriefPdf(brief: StakeholderBrief) {
  const bytes = await briefPdf(brief)
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const safe = brief.stakeholder.name.replace(/[^\w\s.-]/g, '').trim()
  a.href = url
  a.download = `Meeting brief - ${safe} - ${new Date(brief.generatedAt).toISOString().slice(0, 10)}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
