import { describe, it, expect } from 'vitest'
import { checkSubmissionProximity, formatKm } from './embed-proximity'

const CENTRE = { latitude: 52.1975846, longitude: 0.1391537 }

// ~0.009 degrees of latitude is roughly 1 km
const north = (km: number) => ({ latitude: CENTRE.latitude + km * 0.009, longitude: CENTRE.longitude })

describe('checkSubmissionProximity', () => {
  it('accepts a pin on the site', () => {
    const check = checkSubmissionProximity([north(0.5)], CENTRE, null)
    expect(check?.ok).toBe(true)
    expect(check?.limitKm).toBe(10)
  })

  it('rejects a pin tens of km from the site', () => {
    const check = checkSubmissionProximity([north(25)], CENTRE, null)
    expect(check?.ok).toBe(false)
    expect(Math.round(check!.distanceKm)).toBe(25)
  })

  it('judges a shape by its furthest vertex', () => {
    const check = checkSubmissionProximity([north(1), north(30)], CENTRE, null)
    expect(check?.ok).toBe(false)
  })

  it('scales the allowance to a large boundary', () => {
    // A boundary reaching ~20 km from its centroid allows feedback further out
    const boundary = {
      type: 'Polygon',
      coordinates: [[
        [CENTRE.longitude - 0.29, CENTRE.latitude - 0.18],
        [CENTRE.longitude + 0.29, CENTRE.latitude - 0.18],
        [CENTRE.longitude + 0.29, CENTRE.latitude + 0.18],
        [CENTRE.longitude - 0.29, CENTRE.latitude + 0.18],
        [CENTRE.longitude - 0.29, CENTRE.latitude - 0.18],
      ]],
    }
    const check = checkSubmissionProximity([north(25)], CENTRE, boundary)
    expect(check!.limitKm).toBeGreaterThan(50)
    expect(check?.ok).toBe(true)
  })

  it('returns null when there is nothing to measure', () => {
    expect(checkSubmissionProximity([north(50)], null, null)).toBeNull()
    expect(checkSubmissionProximity([], CENTRE, null)).toBeNull()
  })
})

describe('formatKm', () => {
  it('keeps a decimal when near and rounds when far', () => {
    expect(formatKm(2.345)).toBe('2.3')
    expect(formatKm(23.4)).toBe('23')
  })
})
