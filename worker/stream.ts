import type { StreamEvent } from '../shared/events.ts'
import { exchangeCode, type FsqConfig, FsqError, readHistory } from './foursquare.ts'
import { describe, type Log } from './log.ts'

/**
 * Exchanges the code and streams newly seen country codes as they are found.
 * The token lives only inside this call; nothing but codes and counts is sent.
 */
export function streamCountries(
  cfg: FsqConfig,
  code: string,
  log: Log,
): ReadableStream<Uint8Array> {
  const started = Date.now()
  const read = { fetched: 0, total: 0 }
  const progress = () => ({ ...read, ms: Date.now() - started })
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
            Object.assign(read, { fetched, total })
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
        log({ event: 'read_done', ...progress() })
      }
      // Not awaited: start() must return for the response to begin.
      run()
        .catch((e) => {
          // The visitor left; the failure is only our own cancellation.
          if (abort.signal.aborted) return log({ event: 'read_cancelled', ...progress() })
          if (e instanceof FsqError) {
            const { stage, kind, status, reason, detail } = e
            log({ event: 'read_failed', stage, kind, status, reason, detail, ...progress() })
          } else log({ event: 'read_failed', ...describe(e), ...progress() })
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
