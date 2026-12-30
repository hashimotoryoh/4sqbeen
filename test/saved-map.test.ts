import { describe, expect, it } from 'vitest'
import { canFetch, decodeSavedMap, encodeSavedMap } from '../shared/saved-map.ts'
import { SHARE_ORDER } from '../shared/share-code.ts'

describe('saved map', () => {
  it.each([true, false])('round-trips every place, complete: %s', (complete) => {
    const map = { countries: [...SHARE_ORDER], complete }
    const value = encodeSavedMap(map)!
    expect(decodeSavedMap(value)).toEqual(map)
    // Safe in a cookie without escaping.
    expect(value).toMatch(/^[\w.-]+$/)
  })

  it('has nothing to save without a country', () =>
    expect(encodeSavedMap({ countries: [], complete: true })).toBeNull())

  it('ignores anything it did not write', () => {
    const good = encodeSavedMap({ countries: ['JP'], complete: true })!
    for (const bad of [undefined, '', 'full', '.full', `${good}.x`, good.replace('full', 'all')])
      expect(decodeSavedMap(bad), bad).toBeNull()
  })

  it('allows reading until the whole history was read', () => {
    expect(canFetch(null)).toBe(true)
    expect(canFetch({ countries: ['JP'], complete: false })).toBe(true)
    expect(canFetch({ countries: ['JP'], complete: true })).toBe(false)
  })
})
