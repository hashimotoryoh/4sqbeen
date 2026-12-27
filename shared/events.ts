/** Lines of the newline-delimited JSON stream returned by POST /api/checkins. */
export type ErrorKind =
  | 'payment_required'
  | 'rate_limited_or_forbidden'
  | 'unauthorized'
  | 'upstream'
  | 'bad_response'
  | 'state'
  | 'busy'

export type StreamEvent =
  | { type: 'progress'; fetched: number; total: number; countries: string[] }
  | { type: 'done'; fetched: number; total: number; withoutCountry: number }
  | { type: 'error'; kind: ErrorKind }
