import type { StreamEvent } from '../../shared/events.ts'

/** Yields each line of a newline-delimited JSON response. Throws when it was cut off within a line. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  for (;;) {
    const { done, value } = await reader.read()
    rest += decoder.decode(value, { stream: !done })
    const lines = rest.split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) if (line) yield JSON.parse(line) as StreamEvent
    if (done) {
      // A refusal is one plain JSON object, without a line break at the end.
      if (rest.trim()) yield JSON.parse(rest) as StreamEvent
      return
    }
  }
}
