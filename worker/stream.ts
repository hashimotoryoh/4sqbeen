import type { StreamEvent } from '../shared/events.ts'
import { exchangeCode, type FsqConfig, FsqError, readHistory, redact } from './foursquare.ts'

/**
 * The only log line we write ourselves. The response has already begun as 200 by now, so
 * Cloudflare's own request log cannot show that the reading failed, or why.
 */
function logFailure(e: unknown) {
  if (e instanceof FsqError) {
    const { stage, kind, status, reason, detail } = e
    console.error({ stage, kind, status, reason, detail })
  } else if (e instanceof Error) console.error({ reason: e.name, detail: redact(e.message) })
}

/**
 * Exchanges the code and streams newly seen country codes as they are found.
 * The token lives only inside this call; nothing but codes and counts is sent.
 */
export function streamCountries(cfg: FsqConfig, code: string): ReadableStream<Uint8Array> {
  const abort = new AbortController()
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      const send = (event: StreamEvent) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      }
      const run = async () => {
        const known = new Set<string>()
        let withoutCountry = 0
        const token = await exchangeCode(cfg, code, abort.signal)
        const result = await readHistory(
          cfg,
          token,
          (fresh, fetched, total) => {
            const countries: string[] = []
            for (const checkin of fresh) {
              const cc = checkin.venue?.location?.cc?.toUpperCase()
              if (!cc || !/^[A-Z]{2}$/.test(cc)) withoutCountry++
              else if (!known.has(cc)) {
                known.add(cc)
                countries.push(cc)
              }
            }
            send({ type: 'progress', fetched, total, countries })
          },
          abort.signal,
        )
        send({ type: 'done', ...result, withoutCountry })
      }
      // Not awaited: start() must return for the response to begin.
      run()
        .catch((e) => {
          // The visitor left; the failure is only our own cancellation.
          if (abort.signal.aborted) return
          logFailure(e)
          send({ type: 'error', kind: e instanceof FsqError ? e.kind : 'upstream' })
        })
        .finally(() => {
          if (!abort.signal.aborted) controller.close()
        })
    },
    cancel() {
      // The visitor left: stop spending their quota.
      abort.abort()
    },
  })
}
