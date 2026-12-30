import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeAll, describe, expect, it } from 'vitest'
import { COUNTRIES, ISO_TOTAL, REGIONS, sortByIso } from '../shared/iso.ts'
import { SHARE_ORDER } from '../shared/share-code.ts'
import { readEvents } from '../src/lib/stream.ts'

interface MapData {
  width: number
  height: number
  countries: Record<string, { d?: string; p?: [number, number] }>
}

describe.each(['map', 'world'])('%s.json', (name) => {
  let map: MapData
  beforeAll(() => {
    execFileSync(process.execPath, ['scripts/build-map.mjs'])
    map = JSON.parse(readFileSync(`src/data/${name}.json`, 'utf8'))
  })

  it('can show every ISO entry, and Kosovo', () => {
    expect(Object.keys(map.countries).sort()).toEqual([...COUNTRIES, ...REGIONS, 'XK'].sort())
    expect(Object.entries(map.countries).filter(([, c]) => !c.d && !c.p)).toEqual([])
  })

  it('marks places too small to see with a dot', () => {
    for (const c of ['SG', 'HK', 'MO', 'MT', 'MV', 'MC', 'VA', 'GU', 'RE'])
      expect(map.countries[c]?.p, c).toBeDefined()
    for (const c of ['JP', 'TW', 'FR', 'GF']) expect(map.countries[c]?.p, c).toBeUndefined()
  })

  it('stays inside its frame, so repeated copies do not overlap', () => {
    for (const [code, { d = '' }] of Object.entries(map.countries)) {
      for (const [, x, y] of d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)) {
        if (
          Number(x) < -0.1 ||
          Number(x) > map.width + 0.1 ||
          Number(y) < -0.1 ||
          Number(y) > map.height + 1
        )
          throw new Error(`${code}: ${x},${y}`)
      }
    }
  })
})

describe('countries and regions', () => {
  it('follows ISO 3166-1: 194 independent entries and 55 others', () => {
    const official = Object.values(
      createRequire(import.meta.url)('i18n-iso-countries').getNumericCodes(),
    ).filter((c) => c !== 'XK')
    expect([...COUNTRIES, ...REGIONS].sort()).toEqual(official.sort())
    expect([COUNTRIES.length, REGIONS.length]).toEqual([194, 55])
  })

  it('keeps Kosovo out of the count, so it never exceeds the total', () => {
    expect(sortByIso(['JP', 'HK', 'XK'])).toEqual({
      countries: ['JP'],
      regions: ['HK'],
      other: ['XK'],
      total: 2,
    })
    expect(sortByIso(SHARE_ORDER).total).toBe(ISO_TOTAL)
  })
})

it('reads events split at arbitrary byte positions', async () => {
  const text =
    '{"type":"error","kind":"state"}\n{"type":"progress","fetched":1,"total":1,"countries":["JP"]}\n'
  const bytes = new TextEncoder().encode(text)
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const b of bytes) c.enqueue(new Uint8Array([b]))
      c.close()
    },
  })
  const events = []
  for await (const e of readEvents(body)) events.push(e.type)
  expect(events).toEqual(['error', 'progress'])
})

const eventsOf = async (text: string) => {
  const events = []
  for await (const e of readEvents(new Response(text).body!)) events.push(e)
  return events
}

it('reads a refusal that has no line break at the end', async () =>
  expect(await eventsOf('{"type":"error","kind":"state"}')).toEqual([
    { type: 'error', kind: 'state' },
  ]))

it('fails when the response was cut off within a line', () =>
  expect(
    eventsOf('{"type":"progress","fetched":1,"total":2,"countries":[]}\n{"type":"do'),
  ).rejects.toThrow())
