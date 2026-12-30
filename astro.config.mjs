import { execFileSync } from 'node:child_process'
import svelte from '@astrojs/svelte'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

/** The deploy names the release it was started by; elsewhere the newest tag stands in. */
function release() {
  if (process.env.RELEASE_TAG) return process.env.RELEASE_TAG
  try {
    return execFileSync('git', ['describe', '--tags', '--abbrev=0'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    // A shallow clone, as in CI, has no tags.
    return '0.0.0'
  }
}

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  integrations: [svelte()],
  vite: {
    plugins: [tailwindcss()],
    define: { __RELEASE__: JSON.stringify(release()) },
  },
  // Emits a per-page Content-Security-Policy with hashes for Astro's own inline code.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        "object-src 'none'",
      ],
    },
  },
})
