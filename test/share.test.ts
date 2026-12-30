import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { decodeShare, encodeShare, SHARE_ORDER } from '../shared/share-code.ts'
import { FORMATS, shareSvg } from '../shared/share-image.ts'
import app, { type Env } from '../worker/index.ts'

const renderCard = vi.hoisted(() => vi.fn(async () => new Uint8Array([1, 2, 3])))
vi.mock('../worker/og.ts', () => ({ renderCard }))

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

  it('keeps the published order, so old links never change meaning', () => {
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

const TEMPLATE =
  '<html lang="LANG"><meta content="__COUNT__"><meta content="__ORIGIN__/og/__CODE__.png"></html>'
const assets = {
  fetch: async (input: URL) => {
    const lang = input.pathname.match(/^\/(\w+)\/shared\/$/)?.[1]
    return lang
      ? new Response(TEMPLATE.replace('LANG', lang))
      : new Response('missing', { status: 404 })
  },
} as unknown as Fetcher
const get = (path: string, headers: Record<string, string> = {}, env: Env = {}) =>
  app.request(`${ORIGIN}${path}`, { headers }, { ASSETS: assets, ...env })

describe('shared page', () => {
  it('fills in the card details', async () => {
    const res = await get(`/s/${CODE}?l=ja`)
    expect(await res.text()).toBe(
      `<html lang="ja"><meta content="3"><meta content="${ORIGIN}/og/${CODE}.png"></html>`,
    )
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex')
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'")
  })

  it("prefers the reader's language over the sharer's", async () => {
    expect(await (await get(`/s/${CODE}?l=ja`, { 'Accept-Language': 'en' })).text()).toContain(
      'lang="en"',
    )
    expect(
      await (await get(`/s/${CODE}?l=ja`, { 'Accept-Language': 'en', Cookie: 'lang=ja' })).text(),
    ).toContain('lang="ja"')
    expect(await (await get(`/s/${CODE}?l=../x`)).text()).toContain('lang="en"')
  })

  it('returns 404 for a bad code', async () => {
    expect((await get('/s/nope')).status).toBe(404)
    expect((await get('/s/%3Cscript%3E')).status).toBe(404)
  })
})

describe('card image', () => {
  it('draws the decoded countries and may be cached', async () => {
    const res = await get(`/og/${CODE}.png`)
    expect(res.headers.get('Content-Type')).toBe('image/png')
    expect(res.headers.get('Cache-Control')).toContain('public')
    expect(renderCard).toHaveBeenLastCalledWith(['JP', 'SG', 'TW'])
  })

  it('does not draw for bad codes or past the limit', async () => {
    renderCard.mockClear()
    expect((await get('/og/nope.png')).status).toBe(404)
    const IMAGE_LIMIT = { limit: async () => ({ success: false }) } as unknown as RateLimit
    expect((await get(`/og/${CODE}.png`, {}, { IMAGE_LIMIT })).status).toBe(429)
    expect(renderCard).not.toHaveBeenCalled()
  })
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
