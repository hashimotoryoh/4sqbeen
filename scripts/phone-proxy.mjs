// Lets a phone on the same Wi-Fi open the demo that `npm run demo` is serving. HTTPS is required for the share sheet and
// clipboard, so this uses a throwaway self-signed certificate; the phone shows a warning once.
// Only the dummy-data demo may sit behind this: never point it at `npm run dev`.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:https'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'

const APP = 'http://localhost:8789'
const MOCK = 'http://localhost:8788'
const MOCK_PATHS = ['/oauth2/authenticate', '/demo/custom', '/demo/reset']
const PORT = 8790

function lanAddress() {
  const found = Object.entries(networkInterfaces())
    .filter(([name]) => /^(en|eth|wl)/.test(name))
    .flatMap(([, list]) => list ?? [])
    .find((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
  return found?.address
}

function certificate(address) {
  const dir = mkdtempSync(join(tmpdir(), '4sqbeen-'))
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')]
  try {
    execFileSync(
      'openssl',
      [
        ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '7'],
        ...['-subj', '/CN=4sqBeen demo', '-addext', `subjectAltName=IP:${address}`],
        ...['-keyout', key, '-out', cert],
      ],
      { stdio: 'ignore' },
    )
    return { key: readFileSync(key), cert: readFileSync(cert) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const address = lanAddress()
if (!address) {
  console.error('Wi-Fiのアドレスが見つかりません。接続を確認してください。')
  process.exit(1)
}
const origin = `https://${address}:${PORT}`

// Only the demo has the chooser, so this also refuses to expose anything else.
const demo = await fetch(`${APP}/api/login`, { redirect: 'manual' }).catch(() => null)
if (!demo?.headers.get('location')?.startsWith(`${MOCK}/oauth2/`)) {
  console.error('デモが動いていません。先に npm run demo を起動してください。')
  process.exit(1)
}

const server = createServer(certificate(address), (req, res) => {
  const path = req.url.split('?')[0]
  // Wrangler's own local endpoints.
  if (!path.startsWith('/') || path.startsWith('/cdn-cgi/')) return res.writeHead(404).end()
  const toMock = MOCK_PATHS.includes(path)
  const target = new URL(toMock ? MOCK : APP)
  const headers = { ...req.headers, host: target.host }
  // The app accepts only its own origin, so translate ours and leave any other as it is.
  if (headers.origin === origin) headers.origin = APP

  const upstream = request(
    { host: 'localhost', port: target.port, method: req.method, path: req.url, headers },
    (reply) => {
      const out = { ...reply.headers }
      for (const base of [APP, MOCK])
        if (out.location?.startsWith(`${base}/`)) out.location = out.location.slice(base.length)
      if (!toMock || !out['content-type']?.startsWith('text/html')) {
        res.writeHead(reply.statusCode, out)
        return reply.pipe(res)
      }
      // The chooser links back to localhost, which on a phone is the phone itself.
      const chunks = []
      reply.on('data', (c) => chunks.push(c))
      reply.on('end', () => {
        delete out['content-length']
        delete out['transfer-encoding']
        res.writeHead(reply.statusCode, out)
        res.end(Buffer.concat(chunks).toString().replaceAll(`href="${APP}/`, 'href="/'))
      })
    },
  )
  upstream.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()))
  res.on('close', () => upstream.destroy())
  req.pipe(upstream)
})
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `ポート${PORT}が使用中です。` : e.message)
  process.exit(1)
})
server.listen(PORT, address, () => {
  console.log(`\nスマホで開くURL(同じWi-Fiのみ): ${origin}\n`)
})
