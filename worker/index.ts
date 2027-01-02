import { type Context, Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import type { StreamEvent } from '../shared/events.ts'
import { isLanguage, type Language, negotiate } from '../shared/languages.ts'
import {
  canFetch,
  decodeSavedMap,
  encodeSavedMap,
  MAP_COOKIE,
  MAP_MAX_AGE,
} from '../shared/saved-map.ts'
import { SITE_ORIGIN } from '../src/site.ts'
import { authorizeUrl, type FsqConfig } from './foursquare.ts'
import { streamCountries } from './stream.ts'

export interface Env {
  FSQ_CLIENT_ID?: string
  FSQ_CLIENT_SECRET?: string
  /** Per visitor, per minute. Absent in unit tests. */
  API_LIMIT?: RateLimit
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

/** The address is used only as a short-lived counter key here. */
async function overLimit(c: Ctx, limiter: RateLimit | undefined): Promise<boolean> {
  if (!limiter) return false
  return !(await limiter.limit({ key: c.req.header('CF-Connecting-IP') ?? 'unknown' })).success
}

/** Explicit choice, then the browser. */
function pickLanguage(c: Ctx): Language {
  const chosen = getCookie(c, 'lang')
  if (isLanguage(chosen)) return chosen
  return negotiate(c.req.header('Accept-Language'))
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

// Hono's default handler logs the error, which could carry request details.
app.onError((_, c) => c.text('Internal error', 500))

app.get('/', (c) => {
  c.header('Vary', 'Accept-Language, Cookie')
  return c.redirect(`/${pickLanguage(c)}/`)
})

app.get('/api/login', (c) => {
  const cfg = config(c)
  if (!cfg) return c.text('Not configured', 500)
  const asked = c.req.query('lang')
  const lang = isLanguage(asked) ? asked : negotiate(c.req.header('Accept-Language'))
  if (!canFetch(savedMap(c))) return c.redirect(`/${lang}/`)
  // The language rides in the state so the callback can return to the right page.
  const state = `${lang}.${crypto.randomUUID()}`
  writeState(c, state, 600)
  return c.redirect(authorizeUrl(cfg, state))
})

app.get('/callback', (c) => {
  const state = c.req.query('state') ?? ''
  const lang = state.split('.')[0]
  const code = c.req.query('code')
  // A fragment is never sent to a server, so the code stays out of later requests.
  const fragment = new URLSearchParams(code ? { code, state } : { error: 'denied' })
  return c.redirect(
    `/${isLanguage(lang) ? lang : negotiate(c.req.header('Accept-Language'))}/#${fragment}`,
  )
})

app.post('/api/checkins', async (c) => {
  const cfg = config(c)
  if (!cfg) return c.text('Not configured', 500)
  const fail = () => c.json({ type: 'error', kind: 'state' } satisfies StreamEvent, 400)

  if (c.req.header('Origin') !== appOrigin(c) || !canFetch(savedMap(c))) return fail()
  if (await overLimit(c, c.env.API_LIMIT))
    return c.json({ type: 'error', kind: 'busy' } satisfies StreamEvent, 429)
  const expected = getCookie(c, stateCookie(c))
  writeState(c, '', 0)
  const body = (await c.req.json().catch(() => null)) as { code?: unknown; state?: unknown } | null
  if (!expected || body?.state !== expected) return fail()
  if (typeof body.code !== 'string' || !body.code || body.code.length > 512) return fail()

  return c.body(streamCountries(cfg, body.code), 200, {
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

export default app
