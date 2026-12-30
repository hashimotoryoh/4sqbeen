import { decodeShare, encodeShare } from './share-code.ts'

/**
 * The visitor's own map, kept in one cookie so Foursquare is asked only once.
 * Value: "{share code}.full" or "{share code}.part".
 */
export const MAP_COOKIE = 'map'
/** Browsers cap cookies at 400 days; every visit starts the year again. */
export const MAP_MAX_AGE = 31_536_000

export interface SavedMap {
  countries: string[]
  /** The whole history was read. */
  complete: boolean
}

/** Null when there is nothing on the map worth keeping. */
export function encodeSavedMap({ countries, complete }: SavedMap): string | null {
  const code = encodeShare(countries)
  return code && `${code}.${complete ? 'full' : 'part'}`
}

export function decodeSavedMap(value: string | undefined): SavedMap | null {
  const [code = '', status, ...rest] = (value ?? '').split('.')
  if ((status !== 'full' && status !== 'part') || rest.length > 0) return null
  const countries = decodeShare(code)
  return countries && { countries, complete: status === 'full' }
}

/**
 * Whether the visitor may read their history (again). The page and the Worker both ask here,
 * so a plan that allows it any time only has to change this.
 */
export const canFetch = (saved: SavedMap | null) => !saved?.complete
