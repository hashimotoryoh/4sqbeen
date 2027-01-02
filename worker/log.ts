import type { FsqError } from './foursquare.ts'

/**
 * The only place that writes logs. Every field is a fixed word or a status code, never text
 * from a visitor or from Foursquare, so nothing private can slip in.
 */
type Entry =
  | {
      event: 'foursquare_error'
      stage: FsqError['stage']
      kind: string
      status: number
      reason: string
    }
  | { event: 'connect_rejected'; reason: 'no_cookie' | 'state_mismatch' | 'bad_code' }
  | { event: 'unexpected_error' }

export const log = (entry: Entry) => console.error(entry)
