import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeShare, encodeShare, SHARE_ORDER } from '../shared/share-code.ts'
import { FORMATS, shareSvg } from '../shared/share-image.ts'
import app from '../worker/index.ts'

const ORIGIN = 'http://localhost:8787'
const CODE = encodeShare(['JP', 'TW', 'SG'])!

describe('share codes', () => {
  it('round-trips every single country and all of them together', () => {
    for (const c of SHARE_ORDER) expect(decodeShare(encodeShare([c])!)).toEqual([c])
    expect(decodeShare(encodeShare(SHARE_ORDER)!)).toEqual(SHARE_ORDER)
  })

  it('gives one code per map, whatever the order or repeats', () => {
    expect(encodeShare(['SG', 'JP', 'TW', 'JP'])).toBe(CODE)
    expect(CODE).toHaveLength(44)
  })

  it('keeps the published order, so saved maps never change meaning', () => {
    expect(createHash('sha256').update(SHARE_ORDER.slice(0, 250).join(' ')).digest('hex')).toBe(
      'cb94090b5b8042af48119d4e74a12024bff15561c077e3e718fb520e6f1f511b',
    )
    expect(new Set(SHARE_ORDER).size).toBe(SHARE_ORDER.length)
    expect(SHARE_ORDER.length).toBeLessThanOrEqual(256)
  })

  it('covers everything on the map', () => {
    const { countries } = JSON.parse(readFileSync('src/data/world.json', 'utf8'))
    expect(Object.keys(countries).filter((c) => !SHARE_ORDER.includes(c))).toEqual([])
  })

  it('refuses empty, malformed and non-canonical codes', () => {
    expect(encodeShare([])).toBeNull()
    expect(encodeShare(['ZZ'])).toBeNull()
    const unusedBits = '1' + 'A'.repeat(41) + '-A'
    for (const bad of [
      '',
      '1',
      '2' + CODE.slice(1),
      CODE + 'A',
      CODE.slice(0, -1),
      '1' + 'A'.repeat(43),
      '1' + '_'.repeat(43),
      unusedBits,
      CODE.slice(0, -1) + 'B',
      '<script>',
    ]) {
      expect(decodeShare(bad), bad).toBeNull()
    }
  })
})

describe('share image', () => {
  it.each(['wide', 'square', 'story'] as const)(
    'draws %s at its own size, without text or outside references',
    (format) => {
      const svg = shareSvg(['JP', 'SG'], format)
      expect(svg).toContain(`width="${FORMATS[format].width}" height="${FORMATS[format].height}"`)
      expect(svg).not.toMatch(/<text|href|NaN|undefined/)
      expect(svg.match(/<circle/g)).toHaveLength(1)
    },
  )
})

it('tells the visitor when they start too often', async () => {
  const API_LIMIT = { limit: async () => ({ success: false }) } as unknown as RateLimit
  const res = await app.request(
    `${ORIGIN}/api/checkins`,
    { method: 'POST', headers: { Origin: ORIGIN } },
    { FSQ_CLIENT_ID: 'a', FSQ_CLIENT_SECRET: 'b', API_LIMIT },
  )
  expect(res.status).toBe(429)
  expect(await res.json()).toEqual({ type: 'error', kind: 'busy' })
})
