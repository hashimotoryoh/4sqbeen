// 公開したサイトが動いているかを確かめる。Foursquareには接続しない。
//   npm run smoke -- http://localhost:8789
import sample from '../src/data/sample.json' with { type: 'json' }
import { encodeShare } from '../shared/share-code.ts'
import { SITE_ORIGIN } from '../src/site.ts'

const origin = (process.argv[2] ?? SITE_ORIGIN).replace(/\/$/, '')
const share = encodeShare(sample)
// 初回デプロイの直後は、証明書とDNSの準備に数分かかることがある
const RETRY_FOR = 5 * 60_000
const RETRY_EVERY = 10_000

const get = (path, headers = {}) =>
  fetch(origin + path, { headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) })
function expect(condition, message) {
  if (!condition) throw new Error(message)
}
async function page(path, type, ...texts) {
  const res = await get(path)
  expect(res.status === 200, `status ${res.status}`)
  const actual = res.headers.get('Content-Type') ?? ''
  expect(actual.startsWith(type), `Content-Type ${actual}`)
  expect(res.headers.get('X-Content-Type-Options') === 'nosniff', '共通ヘッダーがない')
  if (texts.length > 0) {
    const body = await res.text()
    for (const text of texts) expect(body.includes(text), `「${text}」がない`)
  }
}

const checks = {
  言語の振り分け: async () => {
    const res = await get('/', { 'Accept-Language': 'ja' })
    expect(
      new URL(res.headers.get('Location') ?? '', origin).pathname === '/ja/',
      '/ja/ へ転送されない',
    )
  },
  トップページ: () => page('/ja/', 'text/html', '/api/login?lang=ja', 'content-security-policy'),
  プライバシーポリシー: () => page('/ja/privacy/', 'text/html'),
  'security.txt': () => page('/.well-known/security.txt', 'text/plain', 'Contact:', 'Expires:'),
  連携の開始: async () => {
    const res = await get('/api/login?lang=ja')
    expect(res.status === 302, `status ${res.status}`)
    const target = new URL(res.headers.get('Location') ?? '')
    const callback = target.searchParams.get('redirect_uri')
    expect(callback === `${origin}/callback`, `redirect_uri が ${callback}`)
    expect(target.searchParams.get('client_id'), 'client_id がない')
  },
  共有ページ: () => page(`/s/${share}`, 'text/html', `${origin}/og/${share}.png`),
  リンクカード画像: () => page(`/og/${share}.png`, 'image/png'),
  存在しないページ: async () => {
    const { status } = await get('/no-such-page/')
    expect(status === 404, `status ${status}`)
  },
}

const deadline = Date.now() + RETRY_FOR
for (;;) {
  const connected = await get('/robots.txt').then(
    (res) => res.ok,
    () => false,
  )
  if (connected) break
  if (Date.now() > deadline) {
    console.error(`✖ ${origin} に接続できません。`)
    process.exit(1)
  }
  console.log('  接続を待っています…')
  await new Promise((resolve) => setTimeout(resolve, RETRY_EVERY))
}

let failed = 0
for (const [name, check] of Object.entries(checks)) {
  try {
    await check()
    console.log(`  ✔ ${name}`)
  } catch (error) {
    failed++
    console.error(`  ✖ ${name}: ${error.message}`)
  }
}
if (failed > 0) {
  console.error(`\n${failed}件の問題があります。前の版に戻すには: npx wrangler rollback`)
  process.exit(1)
}
