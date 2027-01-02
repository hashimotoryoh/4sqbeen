import { type Context, Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import type { StreamEvent } from '../shared/events.ts'
import { isLanguage, type Language, negotiate } from '../shared/languages.ts'
import { sortByIso } from '../shared/iso.ts'
import {
  canFetch,
  decodeSavedMap,
  encodeSavedMap,
  MAP_COOKIE,
  MAP_MAX_AGE,
} from '../shared/saved-map.ts'
import { decodeShare } from '../shared/share-code.ts'
import { SITE_ORIGIN } from '../src/site.ts'
import { authorizeUrl, type FsqConfig } from './foursquare.ts'
import { describe, logger, redact } from './log.ts'
import { streamCountries } from './stream.ts'

export interface Env {
  FSQ_CLIENT_ID?: string
  FSQ_CLIENT_SECRET?: string
  ASSETS?: Fetcher
  /** Per visitor, per minute. Absent in unit tests. */
  API_LIMIT?: RateLimit
  IMAGE_LIMIT?: RateLimit
  /** Local mock only. */
  FSQ_OAUTH_BASE?: string
  FSQ_API_BASE?: string
}
type Ctx = Context<{ Bindings: Env }>

/** The one origin we send people back to; never derived from an arbitrary Host header. */
function appOrigin(c: Ctx): string {
  const url = new URL(c.req.url)
  return url.hostname === 'localhost' ? url.origin : SITE_ORIGIN
}

function config(c: Ctx): FsqConfig | null {
  if (!c.env.FSQ_CLIENT_ID || !c.env.FSQ_CLIENT_SECRET) return null
  return {
    clientId: c.env.FSQ_CLIENT_ID,
    clientSecret: c.env.FSQ_CLIENT_SECRET,
    redirectUri: `${appOrigin(c)}/callback`,
    oauthBase: c.env.FSQ_OAUTH_BASE ?? 'https://foursquare.com',
    apiBase: c.env.FSQ_API_BASE ?? 'https://api.foursquare.com',
  }
}

const isSecure = (c: Ctx) => new URL(c.req.url).protocol === 'https:'
/** `__Host-` needs Secure, which plain-http localhost cannot rely on in every browser. */
const stateCookie = (c: Ctx) => (isSecure(c) ? '__Host-oauth_state' : 'oauth_state')
function writeState(c: Ctx, value: string, maxAge: number) {
  setCookie(c, stateCookie(c), value, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecure(c),
    maxAge,
  })
}

const savedMap = (c: Ctx) => decodeSavedMap(getCookie(c, MAP_COOKIE))

/** The address is used as a short-lived counter key and is never written anywhere. */
async function overLimit(c: Ctx, limiter: RateLimit | undefined): Promise<boolean> {
  if (!limiter) return false
  return !(await limiter.limit({ key: c.req.header('CF-Connecting-IP') ?? 'unknown' })).success
}

/** Explicit choice, then the browser, then a hint for crawlers that state no language. */
function pickLanguage(c: Ctx, hint?: string): Language {
  const chosen = getCookie(c, 'lang')
  if (isLanguage(chosen)) return chosen
  const header = c.req.header('Accept-Language')
  return !header && isLanguage(hint) ? hint : negotiate(header)
}

const app = new Hono<{ Bindings: Env }>()

app.use(async (c, next) => {
  await next()
  const fallback = (name: string, value: string) => {
    if (!c.res.headers.has(name)) c.header(name, value)
  }
  fallback('Cache-Control', 'no-store')
  fallback('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Content-Type-Options', 'nosniff')
  if (isSecure(c)) c.header('Strict-Transport-Security', 'max-age=31536000')
})

// Hono's default handler logs the error as it is, which could carry request details.
app.onError(async (e, c) => {
  const log = await logger(c)
  log({ event: 'internal_error', ...describe(e) })
  return c.text('Internal error', 500)
})

app.get('/', (c) => {
  c.header('Vary', 'Accept-Language, Cookie')
  return c.redirect(`/${pickLanguage(c)}/`)
})

app.get('/api/login', async (c) => {
  const cfg = config(c)
  if (!cfg) {
    const log = await logger(c)
    log({ event: 'not_configured' })
    return c.text('Not configured', 500)
  }
  const asked = c.req.query('lang')
  const lang = isLanguage(asked) ? asked : negotiate(c.req.header('Accept-Language'))
  if (!canFetch(savedMap(c))) return c.redirect(`/${lang}/`)
  // The language rides in the state so the callback can return to the right page.
  const state = `${lang}.${crypto.randomUUID()}`
  writeState(c, state, 600)
  const log = await logger(c, state)
  log({ event: 'connect_started' })
  return c.redirect(authorizeUrl(cfg, state))
})

app.get('/callback', async (c) => {
  const state = c.req.query('state') ?? ''
  const lang = state.split('.')[0]
  const code = c.req.query('code')
  const log = await logger(c, state)
  log({
    event: 'connect_returned',
    outcome: code ? 'code' : 'no_code',
    error: redact(c.req.query('error')) || undefined,
  })
  // A fragment is never sent to a server, so the code stays out of later requests.
  const fragment = new URLSearchParams(code ? { code, state } : { error: 'denied' })
  return c.redirect(
    `/${isLanguage(lang) ? lang : negotiate(c.req.header('Accept-Language'))}/#${fragment}`,
  )
})

app.post('/api/checkins', async (c) => {
  const cfg = config(c)
  if (!cfg) return c.text('Not configured', 500)
  const expected = getCookie(c, stateCookie(c))
  const log = await logger(c, expected)
  const fail = () => c.json({ type: 'error', kind: 'state' } satisfies StreamEvent, 400)

  if (c.req.header('Origin') !== appOrigin(c)) {
    log({ event: 'connect_rejected', reason: 'wrong_origin' })
    return fail()
  }
  if (!canFetch(savedMap(c))) {
    log({ event: 'connect_rejected', reason: 'already_read' })
    return fail()
  }
  if (await overLimit(c, c.env.API_LIMIT)) {
    log({ event: 'connect_rejected', reason: 'rate_limited' })
    return c.json({ type: 'error', kind: 'busy' } satisfies StreamEvent, 429)
  }
  writeState(c, '', 0)
  const body = (await c.req.json().catch(() => null)) as { code?: unknown; state?: unknown } | null
  if (!expected) {
    // Without the cookie, only the page knows which connection this was.
    const state = typeof body?.state === 'string' ? body.state : undefined
    const logByPage = await logger(c, state)
    logByPage({ event: 'connect_rejected', reason: 'no_cookie' })
    return fail()
  }
  if (body?.state !== expected) {
    log({ event: 'connect_rejected', reason: 'state_mismatch' })
    return fail()
  }
  if (typeof body.code !== 'string' || !body.code || body.code.length > 512) {
    log({ event: 'connect_rejected', reason: 'bad_code' })
    return fail()
  }

  return c.body(streamCountries(cfg, body.code, log), 200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    // Compression would hold lines back until a buffer fills.
    'Content-Encoding': 'identity',
  })
})

/** Sends the page's own cookie back unchanged: Safari keeps those from a server far longer. */
app.post('/api/map', (c) => {
  if (c.req.header('Origin') !== appOrigin(c)) return c.body(null, 400)
  const saved = savedMap(c)
  const value = saved && encodeSavedMap(saved)
  if (value)
    // Not HttpOnly: the page is static, so its script reads the map from here.
    setCookie(c, MAP_COOKIE, value, {
      path: '/',
      sameSite: 'Lax',
      secure: isSecure(c),
      maxAge: MAP_MAX_AGE,
    })
  return c.body(null, 204)
})

/** A shared map. The page is static; only the link-card details are filled in here. */
app.get('/s/:code', async (c) => {
  const code = c.req.param('code')
  const countries = decodeShare(code)
  const origin = appOrigin(c)
  if (!c.env.ASSETS) return c.text('Not configured', 500)
  if (!countries) return c.env.ASSETS.fetch(new URL('/404/not-found/', origin))

  const page = await c.env.ASSETS.fetch(
    new URL(`/${pickLanguage(c, c.req.query('l'))}/shared/`, origin),
  )
  if (!page.ok) return c.text('Not found', 404)
  // Safe without escaping: the code has passed a strict pattern and the rest is ours.
  const html = (await page.text())
    .replaceAll('__COUNT__', String(sortByIso(countries).total))
    .replaceAll('__CODE__', code)
    .replaceAll('__ORIGIN__', origin)
  return c.html(html, 200, {
    // The page carries its own detailed policy in a meta tag.
    'Content-Security-Policy': "frame-ancestors 'none'",
    'X-Robots-Tag': 'noindex',
    Vary: 'Accept-Language, Cookie',
  })
})

app.get('/og/:file{.+\\.png}', async (c) => {
  const code = c.req.param('file').slice(0, -'.png'.length)
  const countries = decodeShare(code)
  if (!countries) return c.text('Not found', 404)

  // Keyed by path alone, so query strings cannot force a new drawing.
  const key = new Request(new URL(`/og/${code}.png`, c.req.url))
  const cache =
    typeof caches === 'undefined' ? undefined : (caches as unknown as { default: Cache }).default
  const hit = await cache?.match(key)
  if (hit) return new Response(hit.body, hit)
  if (await overLimit(c, c.env.IMAGE_LIMIT))
    return c.text('Too many requests', 429, { 'Retry-After': '60' })

  const { renderCard } = await import('./og.ts')
  const response = new Response(await renderCard(countries), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=2592000',
      'X-Robots-Tag': 'noindex',
    },
  })
  if (cache) c.executionCtx.waitUntil(cache.put(key, response.clone()))
  return response
})

export default app
