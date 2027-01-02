import type { Context } from 'hono'
import type { FsqError } from './foursquare.ts'

/**
 * The only place that writes logs. Enough to explain a failed connection, and no more:
 * never the code, state, token, client secret, IP address, or which countries were visited.
 * Keep the privacy policy (src/legal) in step with what is written here.
 */
type Entry =
  | { event: 'not_configured' }
  | { event: 'connect_started' }
  | { event: 'connect_returned'; outcome: 'code' | 'no_code'; error?: string }
  | {
      event: 'connect_rejected'
      reason:
        | 'wrong_origin'
        | 'already_read'
        | 'rate_limited'
        | 'no_cookie'
        | 'state_mismatch'
        | 'bad_code'
    }
  | ({ event: 'read_done' | 'read_cancelled' } & Progress)
  | ({ event: 'read_failed' } & Progress & Failure)
  | ({ event: 'internal_error' } & Failure)

interface Progress {
  fetched: number
  total: number
  ms: number
}
type Failure = Partial<Pick<FsqError, 'stage' | 'kind' | 'status'>> & {
  reason: string
  detail: string
}

const FAILURES = new Set<Entry['event']>([
  'not_configured',
  'connect_rejected',
  'read_failed',
  'internal_error',
])

export type Log = (entry: Entry) => void

/**
 * A logger for one request. `attempt` ties the steps of one connection together: it is a hash
 * of the random state, so the state itself cannot be recovered from it.
 */
export async function logger(c: Context, state?: string): Promise<Log> {
  const visitor = {
    attempt: state ? await shortHash(state) : undefined,
    country: (c.req.raw.cf as { country?: string } | undefined)?.country,
    userAgent: c.req.header('User-Agent')?.slice(0, 300),
  }
  return (entry) => console[FAILURES.has(entry.event) ? 'error' : 'log']({ ...entry, ...visitor })
}

async function shortHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest).slice(0, 6)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** Makes text written by others safe to log: known secrets go first, then anything like one. */
export function redact(text: unknown, secrets: readonly string[] = []): string {
  if (typeof text !== 'string') return ''
  return secrets
    .filter(Boolean)
    .reduce((t, secret) => t.replaceAll(secret, '[secret]'), text)
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\S+@\S+/g, '[email]')
    .replace(/[\w.~+/=%-]{24,}/g, '[long]')
    .slice(0, 300)
}

/** For errors that are not Foursquare's answer. */
export const describe = (e: unknown): Failure =>
  e instanceof Error
    ? { reason: redact(e.name), detail: redact(e.message) }
    : { reason: 'unknown', detail: '' }
