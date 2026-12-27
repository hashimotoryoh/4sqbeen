import { SITE_ORIGIN } from '../site.ts'
// Shared maps (/s/) must stay readable: link previews need them, and their noindex only works if crawlers can see it.
export const GET = () =>
  new Response(`User-agent: *
Disallow: /api/
Disallow: /callback

Sitemap: ${SITE_ORIGIN}/sitemap.xml
`)
