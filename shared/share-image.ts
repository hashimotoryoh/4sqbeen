import glyphs from '../src/data/glyphs.json' with { type: 'json' }
import { ISO_TOTAL, sortByIso } from './iso.ts'
import world from '../src/data/world.json' with { type: 'json' }

export const FORMATS = {
  /** X, Facebook, and the site's link card. */
  wide: { width: 1200, height: 630 },
  square: { width: 1080, height: 1080 },
  /** Instagram stories, which cover the top and bottom 250 pixels with their own controls. */
  story: { width: 1080, height: 1920 },
} as const
export type Format = keyof typeof FORMATS

// The light theme in src/styles/global.css. The image has no theme of its own, so every copy looks the same.
const PAGE = '#ffffff'
const INK = '#1f2a2c'
const QUIET = '#5c5c66'
const SEA = '#eeeeee'
const LAND = '#ffffff'
const COAST = '#b4b4bb'
const PRIMARY = '#ffa633'

interface Outline {
  d: string
  w: number
}
interface Country {
  d?: string
  p?: number[]
}

const text = (o: Outline, x: number, y: number, size: number, fill: string) =>
  `<path transform="translate(${x.toFixed(1)} ${y}) scale(${size / 100})" fill="${fill}" d="${o.d}"/>`

function number(
  value: string,
  x: number,
  y: number,
  size: number,
  fill: string,
): { svg: string; end: number } {
  let svg = ''
  for (const n of value) {
    const o = n === '/' ? glyphs.slash : glyphs.digits[Number(n)]!
    svg += text(o, x, y, size, fill)
    x += (o.w * size) / 100
  }
  return { svg, end: x }
}

function map(visited: ReadonlySet<string>, x: number, y: number, width: number): string {
  const scale = width / world.width
  const entries = Object.entries(world.countries as Record<string, Country>)
  let blank = world.extras
  let filled = ''
  let dots = ''
  for (const [code, c] of entries) {
    if (!visited.has(code)) blank += c.d ?? ''
    else {
      if (c.d) filled += c.d
      if (c.p)
        dots += `<circle fill="${PRIMARY}" stroke="${LAND}" stroke-width="1" cx="${c.p[0]}" cy="${c.p[1]}" r="4.5"/>`
    }
  }
  return `<g transform="translate(${x} ${y}) scale(${scale})" stroke="${COAST}" stroke-width="0.5"><path fill="${SEA}" stroke="none" d="${world.sphere}"/><path fill="${LAND}" d="${blank}"/><path fill="${PRIMARY}" d="${filled}"/>${dots}</g>`
}

/** The one drawing used for downloads, phone sharing and the site's own link card. */
export function shareSvg(countries: readonly string[], format: Format): string {
  const { width, height } = FORMATS[format]
  const visited = new Set(countries)
  // Countries and regions together, out of every ISO 3166-1 entry.
  const count = String(sortByIso(countries).total)
  const label = glyphs.many
  let body: string
  if (format === 'wide') {
    const big = number(count, 48, 596, 104, INK)
    const of = number(`/${ISO_TOTAL}`, big.end + 10, 596, 48, QUIET)
    body =
      map(visited, 100, 14, 1000) +
      big.svg +
      of.svg +
      text(label, of.end + 14, 596, 30, INK) +
      text(glyphs.site, width - 48 - glyphs.site.w * 0.3, 566, 30, INK) +
      text(glyphs.credit, width - 48 - glyphs.credit.w * 0.2, 596, 20, QUIET)
  } else {
    const top = format === 'story' ? 380 : 0
    const big = number(count, 52, top + 250, 240, INK)
    body =
      big.svg +
      number(`/${ISO_TOTAL}`, big.end + 20, top + 250, 96, QUIET).svg +
      text(label, 64, top + 316, 46, INK) +
      map(visited, 20, top + 380, 1040) +
      text(glyphs.site, 64, top + 1016, 36, INK) +
      text(glyphs.credit, width - 64 - glyphs.credit.w * 0.26, top + 1016, 26, QUIET)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${PAGE}"/>${body}</svg>`
}
