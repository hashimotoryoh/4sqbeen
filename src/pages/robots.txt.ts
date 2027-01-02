import { SITE_ORIGIN } from '../site.ts'
export const GET = () =>
  new Response(`User-agent: *
Disallow: /api/
Disallow: /callback

Sitemap: ${SITE_ORIGIN}/sitemap.xml
`)
