/**
 * A share code is "1" + the visited countries as one bit each, base64url encoded.
 * It is how the map is kept in the visitor's cookie, and must never go into a URL: those are logged.
 *
 * Saved maps depend on this order. Append new codes at the end; never sort,
 * remove or insert. Up to 256 fit before a new version prefix is needed.
 */
export const SHARE_ORDER: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ ' +
  'BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR ' +
  'CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ' +
  'ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ ' +
  'LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ ' +
  'MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF ' +
  'PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI ' +
  'SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR ' +
  'TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ')

const VERSION = '1'
const BYTES = 32
const PATTERN = /^1[A-Za-z0-9_-]{43}$/
const position = new Map(SHARE_ORDER.map((code, i) => [code, i]))

/** Codes without a place in the list are left out; null when nothing remains. */
export function encodeShare(countries: Iterable<string>): string | null {
  const bytes = new Uint8Array(BYTES)
  for (const code of countries) {
    const i = position.get(code)
    if (i !== undefined) bytes[i >> 3]! |= 1 << (i & 7)
  }
  if (bytes.every((b) => b === 0)) return null
  return (
    VERSION +
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  )
}

/** Null unless the text is exactly what encodeShare would produce. */
export function decodeShare(text: string): string[] | null {
  if (!PATTERN.test(text)) return null
  const raw = atob(text.slice(1).replace(/-/g, '+').replace(/_/g, '/'))
  const countries = SHARE_ORDER.filter((_, i) => raw.charCodeAt(i >> 3) & (1 << (i & 7)))
  // One spelling per map: anything else was not written by us.
  return encodeShare(countries) === text ? countries : null
}
