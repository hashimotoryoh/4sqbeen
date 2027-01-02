// Stands in for Foursquare in tests and in `npm run demo`. Never contacts Foursquare.
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { SHARE_ORDER } from '../shared/share-code.ts'

export const TOKEN = 'MOCK_TOKEN_MUST_NOT_LEAK'
const TRAVELLER =
  'JP US TW HK FR SG TR XK TH VN IT ES DE GB AU BR MX CA KR MY ID IN AE EG MA GR PT CH NL FI IS ZA KE PE AR'.split(
    ' ',
  )
const HEAVY = [
  ...TRAVELLER,
  ...'CN PH KH LA MM LK NP MV QA JO IL AT BE LU CZ PL HU HR SI RO BG SE NO DK EE LV LT IE MT CY NZ FJ CL CO CU'.split(
    ' ',
  ),
]
const SMALL =
  'SG HK MO MC VA SM LI AD MT MV BH GU MP PW NR TV KI MH FM TO WS VC GD BB AG KN LC DM RE MU SC GI JE GG IM'.split(
    ' ',
  )

/**
 * mode: normal, offset-cap (offset repeats page 1 past 500), no-cursor (that, and
 * beforeTimestamp is ignored), no-cc, some-cc, 402, 403, 403-late, flaky, broken
 */
const DEFAULTS = { mode: 'normal', count: 1200, latency: 0, countries: TRAVELLER }

const SCENARIOS = [
  [
    '地図を見る',
    [
      ['旅行好き', '34の国と地域とコソボ、9,000件', { count: 9000, latency: 700 }],
      [
        'ヘビーユーザー',
        `${HEAVY.length - 1}の国と地域とコソボ、30,000件。約20秒かかります`,
        { count: 30000, latency: 900, countries: HEAVY },
      ],
      ['日本だけ', '1か国、800件', { count: 800, latency: 500, countries: ['JP'] }],
      [
        '小さな国と地域',
        '点で表示されるもの中心に35、3,000件',
        { count: 3000, latency: 500, countries: SMALL },
      ],
      [
        'すべて塗る',
        '249の国と地域とコソボ、10,000件',
        { count: 10000, latency: 500, countries: SHARE_ORDER },
      ],
      ['チェックインなし', '0件', { count: 0, latency: 500 }],
    ],
  ],
  [
    'うまくいかない場合を見る',
    [
      [
        '途中で回数の上限',
        '少し塗ったところで止まります',
        { mode: '403-late', count: 9000, latency: 700 },
      ],
      ['最初から回数の上限', '1件も読めません', { mode: '403', latency: 500 }],
      ['一部しか読めない', '1,200件中500件', { mode: 'no-cursor', latency: 500 }],
      ['国の情報が一部ない', '10件に1件', { mode: 'some-cc', count: 2000, latency: 500 }],
      ['Foursquareの制限(402)', '課金などによる拒否', { mode: '402', latency: 500 }],
      ['Foursquareの障害', '通信エラー', { mode: 'broken', latency: 500 }],
    ],
  ],
]

/** Newest first. Mostly home, with each other country as one trip spread over the years. */
function history({ mode, count, countries }) {
  const [home, ...abroad] = countries
  const block = abroad.length ? count / abroad.length : Infinity
  return Array.from({ length: count }, (_, i) => {
    const trip = Math.floor(i / block)
    // Short histories have no room for time at home between trips.
    const away = i > 0 && abroad.length > 0 && (block < 4 || i % block >= block * 0.6)
    const cc = away ? abroad[trip] : home
    const hidden = mode === 'no-cc' || (mode === 'some-cc' && i % 10 === 9)
    return {
      id: `c${i}`,
      // Pairs share a second, to test page boundaries.
      createdAt: 1_790_000_000 - Math.floor((i + 1) / 2) * 3600,
      venue: { name: 'SECRET_VENUE', location: hidden ? {} : { cc, lat: 1, lng: 2 } },
    }
  })
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const isLocal = (url) => URL.canParse(url) && new URL(url).hostname === 'localhost'
function back(redirectUri, params) {
  const url = new URL(redirectUri)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return url.href
}

function chooser(redirectUri, state, register) {
  const link = (s) => esc(back(redirectUri, { code: register(s), state }))
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>ダミーデータを選ぶ</title><style>
:root{color-scheme:light dark}body{font:1rem/1.6 system-ui;max-width:46rem;margin:0 auto;padding:2rem 1rem 4rem}
h1{font-size:1.5rem;margin:0}h2{font-size:1.0625rem;margin:2rem 0 .5rem}ul{list-style:none;margin:0;padding:0}
li a{display:flex;flex-wrap:wrap;gap:0 1rem;padding:.7rem .25rem;border-top:1px solid #8885;text-decoration:none;color:inherit}
li a:hover{background:#8882}b{min-width:13rem}span{opacity:.75}form{display:grid;gap:.75rem;max-width:30rem}
input{font:inherit;width:100%;padding:.5rem;box-sizing:border-box}button{font:inherit;font-weight:700;padding:.6rem 1.2rem;justify-self:start}</style>
<h1>ダミーデータを選ぶ</h1><p>デモ用の画面です。Foursquareには接続しないので、アカウントの上限は減りません。アプリの連打対策はデモでも働き、1分に10回を超えると少し待つ表示になります。</p>
${SCENARIOS.map(
  ([title, items]) =>
    `<h2>${title}</h2><ul>${items.map(([name, note, s]) => `<li><a href="${link(s)}"><b>${name}</b><span>${note}</span></a></li>`).join('')}${
      title === SCENARIOS[1][0]
        ? `<li><a href="${esc(back(redirectUri, { error: 'access_denied', state }))}"><b>連携を許可しない</b><span>許可画面でキャンセルした場合</span></a></li>`
        : ''
    }</ul>`,
).join('')}
<h2>自分で決める</h2><form action="/demo/custom"><input type="hidden" name="redirect_uri" value="${esc(redirectUri)}"><input type="hidden" name="state" value="${esc(state)}">
<label>国コード(2文字、空白か読点区切り)<input name="countries" value="JP TW KR US" required></label>
<label>チェックイン数(1〜100,000)<input name="count" type="number" min="1" max="100000" value="2000" required></label>
<button>このデータで試す</button></form></html>`
}

export function createMock(options = {}) {
  const defaults = { ...DEFAULTS, ...options }
  const histories = new Map()
  /** Short codes, like the real ones: the Worker refuses very long values. */
  const scenarios = new Map([['mock-code', defaults]])
  const register = (scenario) => {
    const full = {
      ...DEFAULTS,
      ...scenario,
      ...(options.latency === undefined ? {} : { latency: options.latency }),
    }
    const code = createHash('sha256').update(JSON.stringify(full)).digest('hex').slice(0, 24)
    scenarios.set(code, full)
    return code
  }
  const failedOnce = new Set()
  const requests = []
  const historyOf = (key, scenario) => {
    if (!histories.has(key)) {
      if (histories.size > 20) histories.clear()
      histories.set(key, history(scenario))
    }
    return histories.get(key)
  }
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const q = url.searchParams
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    const html = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'text/html; charset=utf-8',
        'Referrer-Policy': 'no-referrer',
      })
      res.end(body)
    }
    // A finished map blocks a new start, so trying another scenario needs a way to forget it.
    // Cookies ignore ports, so this reaches the app's cookie on the same host.
    if (url.pathname === '/demo/reset') {
      res.writeHead(302, {
        'Set-Cookie': 'map=; Path=/; Max-Age=0; SameSite=Lax',
        Location: 'http://localhost:8789/',
      })
      return res.end()
    }
    if (url.pathname === '/oauth2/authenticate' || url.pathname === '/demo/custom') {
      const redirectUri = q.get('redirect_uri') ?? ''
      const state = q.get('state') ?? ''
      if (!isLocal(redirectUri)) return html(400, 'redirect_uri must be on localhost')
      if (url.pathname === '/oauth2/authenticate')
        return html(200, chooser(redirectUri, state, register))
      const countries = [
        ...new Set(
          (q.get('countries') ?? '')
            .toUpperCase()
            .split(/[\s,、]+/)
            .filter((c) => SHARE_ORDER.includes(c)),
        ),
      ]
      const count = Math.min(100_000, Math.max(1, Math.floor(Number(q.get('count'))) || 1))
      if (!countries.length)
        return html(
          400,
          '<meta charset=utf-8>国コードを読み取れませんでした。戻って「JP TW」のように入力してください。',
        )
      res.writeHead(302, {
        Location: back(redirectUri, { code: register({ countries, count, latency: 500 }), state }),
      })
      return res.end()
    }
    if (url.pathname === '/oauth2/access_token') {
      failedOnce.clear()
      if (options.tokenError) return json(400, options.tokenError)
      return json(200, { access_token: `${TOKEN}.${q.get('code')}` })
    }
    if (url.pathname !== '/v2/users/self/checkins') return json(404, {})

    requests.push(Object.fromEntries(q))
    const [prefix, code] = (req.headers.authorization ?? '').replace('Bearer ', '').split('.')
    const scenario = scenarios.get(code)
    if (prefix !== TOKEN || !scenario) return json(401, {})
    const { mode, latency } = scenario
    const offset = Number(q.get('offset') ?? 0)
    const reply = () => {
      if (mode === '402') return json(402, { meta: { code: 402 } })
      if (mode === 'broken') return json(500, {})
      if (mode === 'flaky' && !failedOnce.has(url.search)) {
        failedOnce.add(url.search)
        return json(503, {})
      }
      if (mode === '403' || (mode === '403-late' && offset >= 2000)) {
        res.writeHead(403)
        return res.end()
      }
      const all = historyOf(code, scenario)
      const before = mode === 'no-cursor' ? null : q.get('beforeTimestamp')
      const items = before ? all.filter((c) => c.createdAt < Number(before)) : all
      // Reported behaviour: past the cap, offset repeats the first page.
      const start = offset >= 500 && (mode === 'offset-cap' || mode === 'no-cursor') ? 0 : offset
      const limit = Math.min(Number(q.get('limit') ?? 20), 250)
      json(200, {
        response: { checkins: { count: all.length, items: items.slice(start, start + limit) } },
      })
    }
    // A little unevenness, as on a real network.
    if (latency) setTimeout(reply, latency * (0.7 + Math.random() * 0.6))
    else reply()
  })
  return { server, requests }
}
