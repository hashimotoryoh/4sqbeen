import { CONTACT, SITE_ORIGIN } from '../../site.ts'
// RFC 9116 requires an expiry and recommends less than a year, so the site must be deployed at least that often.
const DAYS = 360
export const GET = () =>
  new Response(`Contact: mailto:${CONTACT}
Expires: ${new Date(Date.now() + DAYS * 86_400_000).toISOString().slice(0, 19)}Z
Preferred-Languages: ja, en
Canonical: ${SITE_ORIGIN}/.well-known/security.txt
`)
