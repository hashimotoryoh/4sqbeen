import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMock, TOKEN } from '../scripts/mock-foursquare.mjs'
import type { StreamEvent } from '../shared/events.ts'
import { encodeSavedMap } from '../shared/saved-map.ts'
import { SITE_ORIGIN } from '../src/site.ts'
import app, { type Env } from '../worker/index.ts'
import { redact } from '../worker/log.ts'

const ORIGIN = 'http://localhost:8787'
type MockOptions = Parameters<typeof createMock>[0]
let stop: (() => Promise<void>) | undefined
const logs: unknown[] = []

beforeEach(() => {
  logs.length = 0
  for (const m of ['log', 'error', 'warn', 'info', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a))
  }
})
afterEach(async () => {
  await stop?.()
  stop = undefined
  vi.restoreAllMocks()
})

async function setup(options: MockOptions = {}) {
  const mock = createMock(options)
  await new Promise<void>((r) => mock.server.listen(0, '127.0.0.1', r))
  stop = () => new Promise((r) => mock.server.close(r))
  const base = `http://127.0.0.1:${mock.server.address().port}`
  const env: Env = {
    FSQ_CLIENT_ID: 'id',
    FSQ_CLIENT_SECRET: 'CLIENT_SECRET_MUST_NOT_LEAK',
    FSQ_OAUTH_BASE: base,
    FSQ_API_BASE: base,
  }
  return { env, requests: mock.requests }
}

/** Follows login → callback and returns what the browser would hold. */
async function connect(env: Env, lang = 'ja') {
  const login = await app.request(`${ORIGIN}/api/login?lang=${lang}`, {}, env)
  const cookie = login.headers.get('Set-Cookie')!.split(';')[0]!
  const state = new URL(login.headers.get('Location')!).searchParams.get('state')!
  const callback = await app.request(`${ORIGIN}/callback?code=mock-code&state=${state}`, {}, env)
  return { cookie, state, location: callback.headers.get('Location')! }
}
const post = (env: Env, cookie: string, body: unknown, origin = ORIGIN) =>
  app.request(
    `${ORIGIN}/api/checkins`,
    {
      method: 'POST',
      headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    env,
  )
const parse = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as StreamEvent)

async function run(options: MockOptions) {
  const { env, requests } = await setup(options)
  const { cookie, state } = await connect(env)
  const res = await post(env, cookie, { code: 'mock-code', state })
  const text = await res.text()
  return { res, text, events: parse(text), requests }
}

describe('reading the history', () => {
  it.each([0, 1, 249, 250, 251, 15_000])(
    'reads all %i check-ins, one request per page',
    async (count) => {
      const { events, requests } = await run({ count })
      expect(events.at(-1)).toEqual({
        type: 'done',
        fetched: count,
        total: count,
        withoutCountry: 0,
      })
      expect(requests).toHaveLength(Math.max(1, Math.ceil(count / 250)))
    },
  )

  it('sends every country exactly once, in several steps', async () => {
    const { events } = await run({ count: 5000 })
    const steps = events.flatMap((e) => (e.type === 'progress' ? [e.countries] : []))
    expect(steps.flat()).toHaveLength(35)
    expect(new Set(steps.flat()).size).toBe(35)
    expect(steps.filter((s) => s.length).length).toBeGreaterThan(5)
  })

  it('falls back to timestamps when offset repeats the first page', async () => {
    const { events } = await run({ mode: 'offset-cap', count: 5000 })
    expect(events.at(-1)).toMatchObject({ type: 'done', fetched: 5000, total: 5000 })
  })

  it('ends and reports the shortfall when neither paging method works', async () => {
    const { events } = await run({ mode: 'no-cursor', count: 1200 })
    expect(events.at(-1)).toMatchObject({ type: 'done', fetched: 500, total: 1200 })
  })

  it('counts check-ins without a country', async () => {
    const { events } = await run({ mode: 'no-cc', count: 300 })
    expect(events.at(-1)).toMatchObject({ fetched: 300, withoutCountry: 300 })
  })

  it('recovers when each page fails once', async () => {
    const { events } = await run({ mode: 'flaky', count: 1200 })
    expect(events.at(-1)).toMatchObject({ type: 'done', fetched: 1200 })
  })

  it('stops asking Foursquare once the visitor leaves', async () => {
    const { env, requests } = await setup({ count: 15_000, latency: 20 })
    const { cookie, state } = await connect(env)
    const reader = (await post(env, cookie, { code: 'mock-code', state })).body!.getReader()
    await reader.read()
    await reader.cancel()
    await new Promise((r) => setTimeout(r, 200))
    expect(requests.length).toBeLessThan(15)
  })
})

describe('errors', () => {
  it.each([
    ['402', 'payment_required', 1],
    ['403', 'rate_limited_or_forbidden', 1],
    ['broken', 'upstream', 2],
  ])('reports %s', async (mode, kind, calls) => {
    const { events, requests } = await run({ mode })
    expect(events).toEqual([{ type: 'error', kind }])
    expect(requests).toHaveLength(calls)
  })

  it('keeps earlier countries when the quota runs out midway', async () => {
    const { events } = await run({ mode: '403-late', count: 15_000 })
    expect(events[0]).toMatchObject({ type: 'progress' })
    expect(events.at(-1)).toEqual({ type: 'error', kind: 'rate_limited_or_forbidden' })
  })
})

describe('demo data', () => {
  it('offers a page whose maps have the promised countries, and only returns to localhost', async () => {
    const { env } = await setup({ latency: 0 })
    const authorize = (redirect: string) =>
      fetch(
        `${env.FSQ_OAUTH_BASE}/oauth2/authenticate?${new URLSearchParams({ redirect_uri: redirect, state: 'ja.x' })}`,
      )
    expect((await authorize('https://evil.example/callback')).status).toBe(400)
    const page = await (await authorize(`${ORIGIN}/callback`)).text()
    const links = [...page.matchAll(/href="([^"]+)"/g)].map(
      (m) => new URL(m[1]!.replace(/&#38;/g, '&')),
    )
    expect(links).toHaveLength(13)
    const expected = [35, 70, 1, 35, 250, 0]
    for (const [i, total] of expected.entries()) {
      const { cookie, state } = await connect(env)
      const code = links[i]!.searchParams.get('code')!
      const events = parse(await (await post(env, cookie, { code, state })).text())
      expect(
        events.flatMap((e) => (e.type === 'progress' ? e.countries : [])),
        links[i]!.href,
      ).toHaveLength(total)
      expect(events.at(-1)).toMatchObject({ type: 'done', withoutCountry: 0 })
    }
  })
})

describe('OAuth', () => {
  it('returns to the chosen language with the code in the fragment only', async () => {
    const { env } = await setup()
    const { location } = await connect(env, 'en')
    expect(location).toMatch(/^\/en\/#code=mock-code&state=en\./)
  })

  it('does not follow an unknown language from the state', async () => {
    const { env } = await setup()
    const res = await app.request(`${ORIGIN}/callback?code=x&state=//evil.example.x`, {}, env)
    expect(res.headers.get('Location')).toMatch(/^\/en\/#/)
  })

  it('passes a refusal on without a code', async () => {
    const { env } = await setup()
    const res = await app.request(`${ORIGIN}/callback?error=access_denied&state=ja.x`, {}, env)
    expect(res.headers.get('Location')).toBe('/ja/#error=denied')
  })

  it('rejects bad state, missing cookie and foreign origins before contacting Foursquare', async () => {
    const { env } = await setup()
    const { cookie, state } = await connect(env)
    const spy = vi.spyOn(globalThis, 'fetch')
    const code = 'mock-code'
    for (const res of [
      await post(env, cookie, { code, state: 'ja.wrong' }),
      await post(env, '', { code, state }),
      await post(env, '', { code, state: '' }),
      await post(env, cookie, { code, state }, 'https://evil.example'),
      await post(env, cookie, { state }),
      await post(env, cookie, null),
    ]) {
      expect(res.status).toBe(400)
      expect(parse(await res.text())).toEqual([{ type: 'error', kind: 'state' }])
    }
    expect(spy).not.toHaveBeenCalled()
  })

  it('clears the state cookie on use', async () => {
    const { res } = await run({ count: 1 })
    expect(res.headers.get('Set-Cookie')).toMatch(/^oauth_state=;.*Max-Age=0/)
  })

  it('uses a __Host- cookie over https and always returns to the public origin', async () => {
    const { env } = await setup()
    const res = await app.request('https://evil.example/api/login', {}, env)
    const target = new URL(res.headers.get('Location')!)
    expect(target.searchParams.get('redirect_uri')).toBe(`${SITE_ORIGIN}/callback`)
    const cookie = res.headers.get('Set-Cookie')!
    expect(cookie).toMatch(/^__Host-oauth_state=/)
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/'])
      expect(cookie).toContain(flag)
  })
})

describe('saved map', () => {
  const cookieFor = (complete: boolean) =>
    `map=${encodeSavedMap({ countries: ['JP', 'TW'], complete })}`

  it('refuses to read again once the whole history was read', async () => {
    const { env, requests } = await setup()
    const { cookie, state } = await connect(env)
    const login = await app.request(
      `${ORIGIN}/api/login?lang=ko`,
      { headers: { Cookie: cookieFor(true) } },
      env,
    )
    expect(login.headers.get('Location')).toBe('/ko/')
    const res = await post(env, `${cookie}; ${cookieFor(true)}`, { code: 'mock-code', state })
    expect(res.status).toBe(400)
    expect(requests).toHaveLength(0)
  })

  it.each([cookieFor(false), 'map=broken', 'map=.full'])('allows it with %s', async (map) => {
    const { env } = await setup({ count: 1 })
    const login = await app.request(`${ORIGIN}/api/login`, { headers: { Cookie: map } }, env)
    expect(login.headers.get('Location')).toContain('/oauth2/authenticate')
    const { cookie, state } = await connect(env)
    const res = await post(env, `${cookie}; ${map}`, { code: 'mock-code', state })
    expect(parse(await res.text()).at(-1)).toMatchObject({ type: 'done' })
  })

  const keep = (Cookie: string, Origin = ORIGIN) =>
    app.request(`${ORIGIN}/api/map`, { method: 'POST', headers: { Origin, Cookie } }, {})

  it('sends the same cookie back for another year', async () => {
    for (const complete of [true, false]) {
      const cookie = (await keep(cookieFor(complete))).headers.get('Set-Cookie')!
      expect(cookie.split(';')[0]).toBe(cookieFor(complete))
      expect(cookie).toContain('Max-Age=31536000')
      expect(cookie).not.toContain('HttpOnly')
    }
  })

  it('sends nothing back for a bad cookie or a foreign origin', async () => {
    for (const res of [
      await keep(''),
      await keep('map=broken'),
      await keep(cookieFor(true), 'https://evil.example'),
    ])
      expect(res.headers.get('Set-Cookie')).toBeNull()
  })
})

describe('logs', () => {
  const entries = () => logs.map((l) => (l as Record<string, unknown>[])[0]!)

  it('follows one connection from start to end under one number', async () => {
    const { text } = await run({ count: 300 })
    expect(entries().map((e) => e.event)).toEqual([
      'connect_started',
      'connect_returned',
      'read_done',
    ])
    expect(entries()[2]).toMatchObject({ fetched: 300, total: 300 })
    expect(entries()[0]!.attempt).toMatch(/^[0-9a-f]{12}$/)
    expect(new Set(entries().map((e) => e.attempt)).size).toBe(1)
    expect(text).not.toContain(entries()[0]!.attempt)
  })

  it('keeps the reason for a refused token request, without the values we sent', async () => {
    const { events } = await run({
      tokenError: {
        error: 'invalid_grant',
        error_description: 'Code mock-code of a@example.com is bad for CLIENT_SECRET_MUST_NOT_LEAK',
      },
    })
    expect(events).toEqual([{ type: 'error', kind: 'upstream' }])
    expect(entries().at(-1)).toMatchObject({
      event: 'read_failed',
      stage: 'token',
      kind: 'upstream',
      status: 400,
      reason: 'invalid_grant',
      detail: 'Code [secret] of [email] is bad for [secret]',
    })
  })

  it('records how far the reading got', async () => {
    await run({ mode: '403-late', count: 15_000 })
    const last = entries().at(-1)!
    expect(last).toMatchObject({ event: 'read_failed', stage: 'checkins', status: 403 })
    expect(last.fetched).toBeGreaterThan(0)
    expect(last.total).toBe(15_000)
  })

  it('records a refusal by the visitor', async () => {
    await app.request(`${ORIGIN}/callback?error=access_denied&state=ja.x`, {}, {})
    expect(entries()).toMatchObject([{ outcome: 'no_code', error: 'access_denied' }])
  })

  it('records why a connection was rejected, without its values', async () => {
    const { env } = await setup()
    const { cookie, state } = await connect(env)
    logs.length = 0
    await post(env, cookie, { code: 'mock-code', state }, 'https://evil.example')
    await post(env, '', { code: 'mock-code', state })
    await post(env, cookie, { code: 'mock-code', state: 'x' })
    await post(env, cookie, { state })
    expect(entries().map((e) => e.reason)).toEqual([
      'wrong_origin',
      'no_cookie',
      'state_mismatch',
      'bad_code',
    ])
    for (const s of ['mock-code', state]) expect(JSON.stringify(logs)).not.toContain(s)
  })

  it('never records the address or cookies', async () => {
    const { env } = await setup()
    const headers = { 'CF-Connecting-IP': '203.0.113.9', Cookie: 'x=COOKIE', 'User-Agent': 'UA' }
    await app.request(`${ORIGIN}/api/login`, { headers }, env)
    expect(entries()).toMatchObject([{ event: 'connect_started', userAgent: 'UA' }])
    expect(JSON.stringify(logs)).not.toMatch(/203\.0|COOKIE/)
  })

  it('removes addresses and long values from text written by others', () => {
    expect(redact(`see https://a.example/?code=1 or ${'A1'.repeat(24)}`)).toBe(
      'see [url] or [long]',
    )
    expect(redact({ a: 1 })).toBe('')
  })
})

describe('leaks', () => {
  const secrets = [TOKEN, 'CLIENT_SECRET_MUST_NOT_LEAK', 'SECRET_VENUE', 'mock-code']

  it.each(['normal', '402', '403-late', 'broken'])(
    'exposes nothing private in %s',
    async (mode) => {
      const { res, text } = await run({ mode, count: 2000 })
      const out = text + JSON.stringify([...res.headers]) + JSON.stringify(logs)
      for (const s of secrets) expect(out).not.toContain(s)
    },
  )

  it('exposes nothing when the token request cannot connect', async () => {
    const { env } = await setup()
    const { cookie, state } = await connect(env)
    env.FSQ_OAUTH_BASE = 'http://127.0.0.1:1'
    const text = await (await post(env, cookie, { code: 'mock-code', state })).text()
    expect(parse(text)).toEqual([{ type: 'error', kind: 'upstream' }])
    for (const s of secrets) expect(text + JSON.stringify(logs)).not.toContain(s)
  })
})

describe('root redirect', () => {
  it.each([
    [{ 'Accept-Language': 'ja,en;q=0.8' }, '/ja/'],
    [{ 'Accept-Language': 'fi, en-GB;q=0.7, ja;q=0.9' }, '/ja/'],
    [{ 'Accept-Language': 'fi' }, '/en/'],
    [{}, '/en/'],
    [{ 'Accept-Language': 'ja', Cookie: 'lang=en' }, '/en/'],
    [{ 'Accept-Language': 'ja', Cookie: 'lang=//evil' }, '/ja/'],
  ])('%o → %s', async (headers, expected) => {
    const res = await app.request(`${ORIGIN}/`, { headers: headers as Record<string, string> }, {})
    expect(res.headers.get('Location')).toBe(expected)
  })
})
