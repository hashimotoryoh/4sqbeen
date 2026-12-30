import {
  decodeSavedMap,
  encodeSavedMap,
  MAP_COOKIE,
  MAP_MAX_AGE,
  type SavedMap,
} from '../../shared/saved-map.ts'

export function readSavedMap(): SavedMap | null {
  const prefix = `${MAP_COOKIE}=`
  const pair = document.cookie.split('; ').find((c) => c.startsWith(prefix))
  return decodeSavedMap(pair?.slice(prefix.length))
}

/** Safari drops cookies written by a page after 7 days, so the server sends the same one back. */
export function keepSavedMap() {
  fetch('/api/map', { method: 'POST' }).catch(() => {})
}

/** Writes the cookie only, for a map that is still growing. */
export function storeMap(map: SavedMap) {
  // Another tab may have finished in the meantime; an unfinished map must not replace that one.
  if (!map.complete && readSavedMap()?.complete) return
  const value = encodeSavedMap(map)
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${MAP_COOKIE}=${value ?? ''}; Path=/; Max-Age=${value ? MAP_MAX_AGE : 0}; SameSite=Lax${secure}`
}

/** Returns what is now stored. */
export function saveMap(map: SavedMap): SavedMap | null {
  storeMap(map)
  const stored = readSavedMap()
  if (stored) keepSavedMap()
  return stored
}
