import { LANGUAGES } from '../../shared/languages.ts'
import { SITE_ORIGIN } from '../site.ts'
const PATHS = ['', 'terms/', 'privacy/']
const url = (lang: string, path: string) => `${SITE_ORIGIN}/${lang}/${path}`
export const GET = () =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${PATHS.flatMap((path) => {
  const alternates = LANGUAGES.map(
    (l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${url(l, path)}"/>`,
  ).join('')
  return LANGUAGES.map((l) => `<url><loc>${url(l, path)}</loc>${alternates}</url>`)
}).join('\n')}
</urlset>
`)
