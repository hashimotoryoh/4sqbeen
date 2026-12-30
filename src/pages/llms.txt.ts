import { LANGUAGES } from '../../shared/languages.ts'
import { messages } from '../i18n/index.ts'
import { SITE_NAME, SITE_ORIGIN } from '../site.ts'
export const GET = () =>
  new Response(`# ${SITE_NAME}

> A free web app that reads a person's Swarm (Foursquare) check-in history, with their permission, and fills in the countries and regions they have visited on a world map.

- Access tokens and check-in history are never stored. They exist only in server memory while the history is being read, and the browser receives only country codes and counts.
- The list of visited countries is kept in a cookie in the visitor's own browser, not on the server.
- There are no user accounts, and no public API.
- Counts follow ISO 3166-1: 194 countries (entries marked independent) and 55 regions. Kosovo is filled in but not counted.
- A shared map link (/s/...) contains the list of visited places itself. Treat it as personal information: do not index or collect it.
- This is not an official Foursquare or Swarm service.

## Pages

- [Home](${SITE_ORIGIN}/en/): the map, and where to start
- [Terms of Use](${SITE_ORIGIN}/en/terms/): conditions of use (the Japanese version is authoritative)
- [Privacy Policy](${SITE_ORIGIN}/en/privacy/): what is processed and for how long

## Languages

${LANGUAGES.map((l) => `- [${messages[l].languageName}](${SITE_ORIGIN}/${l}/)`).join('\n')}
`)
