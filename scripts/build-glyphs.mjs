// Turns the few words on the share image into outlines, so neither the Worker
// nor the browser needs a font to draw it. Inter is licensed under the OFL 1.1.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import opentype from 'opentype.js'
import { SITE_NAME } from '../src/site.ts'

const require = createRequire(import.meta.url)
const font = (weight) => {
  const b = readFileSync(
    require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`),
  )
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}
const bold = font(800)
const medium = font(600)
/** Outlines at 100 units per em, baseline at y=0. */
const outline = (f, text) => ({
  d: f.getPath(text, 0, 0, 100).toPathData(1),
  w: Math.round(f.getAdvanceWidth(text, 100) * 10) / 10,
})

writeFileSync(
  'src/data/glyphs.json',
  JSON.stringify({
    digits: [...'0123456789'].map((n) => outline(bold, n)),
    slash: outline(medium, '/'),
    site: outline(bold, SITE_NAME),
    many: outline(medium, 'countries and regions'),
    credit: outline(medium, 'Powered by Foursquare'),
  }),
)
