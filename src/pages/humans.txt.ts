import { LANGUAGES } from '../../shared/languages.ts'
import { LEGAL_UPDATED, OPERATOR, SITE_NAME, SITE_ORIGIN } from '../site.ts'
export const GET = () =>
  new Response(`/* TEAM */
Operator: ${OPERATOR.en} (${OPERATOR.ja})
Contact: ${SITE_ORIGIN}/en/privacy/

/* THANKS */
Check-in data: Powered by Foursquare
Map data: Natural Earth
Typeface in share images: Inter

/* SITE */
Name: ${SITE_NAME}
Last update: ${LEGAL_UPDATED.replaceAll('-', '/')}
Languages: ${LANGUAGES.join(', ')}
Components: Astro, Svelte, Hono, D3, Tailwind CSS, daisyUI, resvg
Hosting: Cloudflare Workers
`)
