import { describe, expect, it } from 'vitest'
import { fitLogo, isAllowedLogoUrl, loadLogoPng, pngSize } from './project-logo'

// 1x1 transparent PNG
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const PNG_BYTES = Uint8Array.from(atob(PNG_BASE64), c => c.charCodeAt(0))

describe('isAllowedLogoUrl', () => {
  it('accepts a blob PNG under the project’s logos folder', () => {
    expect(isAllowedLogoUrl('https://abc123.public.blob.vercel-storage.com/logos/proj1/logo-x9.png', 'proj1')).toBe(true)
  })

  it('rejects another project’s logo, other folders and other hosts', () => {
    expect(isAllowedLogoUrl('https://abc123.public.blob.vercel-storage.com/logos/proj2/logo.png', 'proj1')).toBe(false)
    expect(isAllowedLogoUrl('https://abc123.public.blob.vercel-storage.com/issues/proj1/photo.png', 'proj1')).toBe(false)
    expect(isAllowedLogoUrl('https://example.com/logos/proj1/logo.png', 'proj1')).toBe(false)
    expect(isAllowedLogoUrl('https://blob.vercel-storage.com.evil.test/logos/proj1/logo.png', 'proj1')).toBe(false)
    expect(isAllowedLogoUrl('http://abc123.public.blob.vercel-storage.com/logos/proj1/logo.png', 'proj1')).toBe(false)
  })

  it('rejects anything that is not a PNG', () => {
    expect(isAllowedLogoUrl('https://abc123.public.blob.vercel-storage.com/logos/proj1/logo.svg', 'proj1')).toBe(false)
    expect(isAllowedLogoUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'proj1')).toBe(false)
    expect(isAllowedLogoUrl('not a url', 'proj1')).toBe(false)
  })

  it('accepts the local data-URL fallback up to its size cap', () => {
    expect(isAllowedLogoUrl(`data:image/png;base64,${PNG_BASE64}`, 'proj1')).toBe(true)
    expect(isAllowedLogoUrl(`data:image/png;base64,${'A'.repeat(2_200_000)}`, 'proj1')).toBe(false)
  })
})

describe('pngSize', () => {
  it('reads the pixel size from the header', () => {
    expect(pngSize(PNG_BYTES)).toEqual({ width: 1, height: 1 })
  })

  it('returns null for bytes that are not a PNG', () => {
    expect(pngSize(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull()
    expect(pngSize(new Uint8Array(4))).toBeNull()
  })
})

describe('fitLogo', () => {
  it('fits a wide logo to the width and a tall one to the height', () => {
    expect(fitLogo(800, 200, 120, 44)).toEqual({ width: 120, height: 30 })
    expect(fitLogo(200, 400, 120, 44)).toEqual({ width: 22, height: 44 })
  })
})

describe('loadLogoPng', () => {
  it('decodes the data-URL fallback', async () => {
    const logo = await loadLogoPng(`data:image/png;base64,${PNG_BASE64}`, 'proj1')
    expect(logo).toMatchObject({ width: 1, height: 1 })
    expect(logo?.bytes.length).toBe(PNG_BYTES.length)
  })

  it('returns null with no logo, a disallowed URL or a payload that is not a PNG', async () => {
    expect(await loadLogoPng(null, 'proj1')).toBeNull()
    expect(await loadLogoPng('https://example.com/logo.png', 'proj1')).toBeNull()
    expect(await loadLogoPng(`data:image/png;base64,${btoa('<svg></svg>')}`, 'proj1')).toBeNull()
  })
})
