// Draws the site icon (a map pin with a check mark, in the light theme's primary colour) and the
// link card, which shows a sample map.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { shareSvg } from '../shared/share-image.ts'
import sample from '../src/data/sample.json' with { type: 'json' }

/** `radius` rounds the corners; phones round square icons themselves. */
const icon = (radius) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${radius}" fill="#ffa633"/><path fill="#1f2a2c" d="M32 11c-9.4 0-17 7.4-17 16.600 0 11.600 17 26.400 17 26.400s17-14.800 17-26.400C49 18.400 41.400 11 32 11z"/><path fill="none" stroke="#ffa633" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" d="M24.500 28.500l5.500 5.500 10-11"/></svg>`

await initWasm(
  readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')),
)
const png = (size, radius) =>
  new Resvg(icon(radius), { fitTo: { mode: 'width', value: size } }).render().asPng()

writeFileSync('public/favicon.svg', icon(14))
writeFileSync('public/icon-192.png', png(192, 14))
writeFileSync('public/icon-512.png', png(512, 14))
writeFileSync('public/apple-touch-icon.png', png(180, 0))
writeFileSync('public/card.png', new Resvg(shareSvg(sample, 'wide')).render().asPng())
