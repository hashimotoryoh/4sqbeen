/** Foursquare v2 client. Errors never carry URLs, tokens or response bodies. */

export const PAGE_LIMIT = 250
const API_VERSION = '20231010'

export interface FsqConfig {
  clientId: string
  clientSecret: string
  redirectUri: string
  oauthBase: string
  apiBase: string
}

export interface Checkin {
  id: string
  createdAt: number
  venue?: { location?: { cc?: string } }
}

export interface CheckinPage {
  total: number
  items: Checkin[]
}

export type FsqErrorKind =
  'payment_required' | 'rate_limited_or_forbidden' | 'unauthorized' | 'upstream' | 'bad_response'

export class FsqError extends Error {
  constructor(
    readonly kind: FsqErrorKind,
    readonly stage: 'token' | 'checkins',
    readonly status: number,
    /** Already redacted, for the log only. */
    readonly reason = '',
    readonly detail = '',
  ) {
    super(`${stage}: ${kind} (${status})`)
  }
}

function classify(status: number): FsqErrorKind {
  if (status === 402) return 'payment_required'
  if (status === 401) return 'unauthorized'
  // Documented behaviour: exceeding the rate limit returns 403, not 429.
  if (status === 403 || status === 429) return 'rate_limited_or_forbidden'
  return 'upstream'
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

/** Foursquare's own words for what went wrong, with the values we sent taken out. */
function explain(body: unknown, secrets: readonly string[]): [reason: string, detail: string] {
  const { error, error_description, meta } = (body ?? {}) as Record<string, unknown>
  const { errorType, errorDetail } = (meta ?? {}) as Record<string, unknown>
  return [redact(error ?? errorType, secrets), redact(error_description ?? errorDetail, secrets)]
}

async function request(
  stage: 'token' | 'checkins',
  url: URL,
  /** Values that must never reach the log. */
  secrets: readonly string[],
  init: RequestInit = {},
  abort?: AbortSignal,
): Promise<Response> {
  const timeout = AbortSignal.timeout(30_000)
  let res: Response
  try {
    res = await fetch(url, {
      ...init,
      redirect: 'manual',
      signal: abort ? AbortSignal.any([abort, timeout]) : timeout,
    })
  } catch (e) {
    // Only the name: the message may contain the URL, which holds secrets.
    throw new FsqError('upstream', stage, 0, e instanceof Error ? redact(e.name) : '')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new FsqError(classify(res.status), stage, res.status, ...explain(body, secrets))
  }
  return res
}

export function authorizeUrl(cfg: FsqConfig, state: string): string {
  const url = new URL('/oauth2/authenticate', cfg.oauthBase)
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    redirect_uri: cfg.redirectUri,
    state,
  }).toString()
  return url.href
}

export async function exchangeCode(
  cfg: FsqConfig,
  code: string,
  abort?: AbortSignal,
): Promise<string> {
  const url = new URL('/oauth2/access_token', cfg.oauthBase)
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: 'authorization_code',
    redirect_uri: cfg.redirectUri,
    code,
  }).toString()
  const secrets = [cfg.clientSecret, code]
  const res = await request('token', url, secrets, {}, abort)
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (typeof body?.access_token !== 'string' || !body.access_token) {
    throw new FsqError('bad_response', 'token', res.status, ...explain(body, secrets))
  }
  return body.access_token
}

export async function fetchPage(
  cfg: Pick<FsqConfig, 'apiBase'>,
  token: string,
  params: Record<string, string | number> = {},
  abort?: AbortSignal,
): Promise<CheckinPage> {
  const url = new URL('/v2/users/self/checkins', cfg.apiBase)
  url.searchParams.set('v', API_VERSION)
  url.searchParams.set('limit', String(PAGE_LIMIT))
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))

  const res = await request(
    'checkins',
    url,
    [token],
    { headers: { Authorization: `Bearer ${token}` } },
    abort,
  )
  const buffer = await res.arrayBuffer().catch(() => {
    throw new FsqError('upstream', 'checkins', res.status)
  })
  let checkins: { count?: unknown; items?: unknown } | undefined
  try {
    checkins = JSON.parse(new TextDecoder().decode(buffer))?.response?.checkins
  } catch {
    /* handled below */
  }
  if (typeof checkins?.count !== 'number' || !Array.isArray(checkins.items)) {
    throw new FsqError('bad_response', 'checkins', res.status)
  }
  return {
    total: checkins.count,
    items: checkins.items as Checkin[],
  }
}

const CONCURRENCY = 6

/**
 * Reads the whole history and calls `onPage` as each page arrives, in no fixed order.
 *
 * Pages are read by offset, several at a time. If that falls short of the reported
 * total (offset paging has been seen to repeat the first page), it walks back from
 * the newest check-in with `beforeTimestamp` instead.
 */
export async function readHistory(
  cfg: Pick<FsqConfig, 'apiBase'>,
  token: string,
  onPage: (fresh: Checkin[], fetched: number, total: number) => void,
  abort: AbortSignal,
): Promise<{ fetched: number; total: number }> {
  const seen = new Set<string>()
  let total = 0
  const accept = (page: CheckinPage) => {
    abort.throwIfAborted()
    const fresh = page.items.filter((c) => !seen.has(c.id) && seen.add(c.id))
    onPage(fresh, seen.size, total)
  }
  /** One retry, for server-side hiccups only. Quota and billing errors are final. */
  const get = async (params: Record<string, number>) => {
    try {
      return await fetchPage(cfg, token, params, abort)
    } catch (e) {
      if (abort.aborted || !(e instanceof FsqError) || e.kind !== 'upstream') throw e
      return fetchPage(cfg, token, params, abort)
    }
  }

  const first = await get({})
  total = first.total
  accept(first)

  let next = PAGE_LIMIT
  let failed = false
  const settled = await Promise.allSettled(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < total && !failed) {
        const offset = next
        next += PAGE_LIMIT
        try {
          accept(await get({ offset }))
        } catch (e) {
          failed = true
          throw e
        }
      }
    }),
  )
  const rejected = settled.find((r) => r.status === 'rejected')
  if (rejected) throw rejected.reason

  if (seen.size < total) {
    let page = first
    const walked = new Set(first.items.map((c) => c.id))
    while (page.items.length > 0 && seen.size < total) {
      // +1 re-requests the boundary second so check-ins sharing it are not lost.
      const oldest = page.items.reduce((m, c) => Math.min(m, c.createdAt), Infinity)
      page = await get({ beforeTimestamp: oldest + 1 })
      const before = walked.size
      for (const c of page.items) walked.add(c.id)
      // No progress: the end, or the server ignored the cursor.
      if (walked.size === before) break
      accept(page)
    }
  }
  return { fetched: seen.size, total }
}
