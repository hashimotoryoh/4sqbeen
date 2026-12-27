import { FORMATS, type Format, shareSvg } from '../../shared/share-image.ts'

/** Draws the image in the browser, so it is never uploaded. */
export async function sharePng(countries: readonly string[], format: Format): Promise<Blob> {
  const { width, height } = FORMATS[format]
  const image = new Image(width, height)
  image.src = `data:image/svg+xml,${encodeURIComponent(shareSvg(countries, format))}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(image, 0, 0, width, height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No image'))), 'image/png'),
  )
}
