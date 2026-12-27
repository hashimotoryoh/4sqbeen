// Runs the app against dummy data on its own port, beside `npm run dev` if needed.
import { spawn } from 'node:child_process'
import { createMock } from './mock-foursquare.mjs'

const { server } = createMock()
server.on('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE'
      ? 'ポート8788が使用中です。別のデモが動いていないか確認してください。'
      : e.message,
  )
  process.exit(1)
})
server.listen(8788, '127.0.0.1', () => {
  const app = spawn(
    'wrangler',
    [
      'dev',
      '--infer-origin-from-routes=false',
      '--port',
      '8789',
      '--env-file',
      '.env.mock',
      '--persist-to',
      '.wrangler/demo',
    ],
    {
      stdio: 'inherit',
      env: { ...process.env, X_LOCAL_OBSERVABILITY: 'false', X_LOCAL_EXPLORER: 'false' },
    },
  )
  app.on('exit', (code) => process.exit(code ?? 0))
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.kill(signal))
})
