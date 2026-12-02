import { describe, it, expect } from 'vitest'
import { distanceKm } from '../../pages/clinic/PartyMap'
import { parseCoord } from '../../components/map/LocationPicker'

describe('map helpers', () => {
  it('computes great-circle distances', () => {
    // Douala -> Yaoundé is about 200 km as the crow flies
    expect(distanceKm([4.0511, 9.7679], [3.848, 11.5021])).toBeGreaterThan(190)
    expect(distanceKm([4.0511, 9.7679], [3.848, 11.5021])).toBeLessThan(200)
    expect(distanceKm([4, 9], [4, 9])).toBe(0)
  })

  it('accepts only coordinates within range', () => {
    expect(parseCoord('4.0511', 90)).toBe(4.0511)
    expect(parseCoord(0, 90)).toBe(0)
    expect(parseCoord('', 90)).toBeNull()
    expect(parseCoord(null, 90)).toBeNull()
    expect(parseCoord('abc', 90)).toBeNull()
    expect(parseCoord(120, 90)).toBeNull()
    expect(parseCoord(-179.9, 180)).toBe(-179.9)
  })
})
