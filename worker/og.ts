import { initWasm, Resvg } from '@resvg/resvg-wasm'
import wasm from '@resvg/resvg-wasm/index_bg.wasm'
import { shareSvg } from '../shared/share-image.ts'

let ready: Promise<void> | undefined

/** Draws the link-card image. Loaded on demand: other requests never pay for it. */
export async function renderCard(countries: readonly string[]): Promise<Uint8Array<ArrayBuffer>> {
  ready ??= initWasm(wasm)
  await ready
  const resvg = new Resvg(shareSvg(countries, 'wide'), { font: { loadSystemFonts: false } })
  const image = resvg.render()
  try {
    return new Uint8Array(image.asPng())
  } finally {
    // WebAssembly memory is not garbage collected.
    image.free()
    resvg.free()
  }
}
