export const TOKEN: string
export function createMock(options?: {
  mode?: string
  count?: number
  latency?: number
  countries?: readonly string[]
  tokenError?: object
}): {
  server: {
    listen(port: number, host: string, cb: () => void): void
    close(cb: () => void): void
    address(): { port: number }
  }
  requests: Record<string, string>[]
}
