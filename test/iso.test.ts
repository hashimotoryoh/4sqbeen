import { expect, it } from 'vitest'
import { flagEmoji } from '../shared/iso.ts'

it('turns a country code into its flag', () => {
  expect(flagEmoji('JP')).toBe('🇯🇵')
  expect(flagEmoji('XK')).toBe('🇽🇰')
})
