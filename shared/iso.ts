/**
 * ISO 3166-1 assigns 249 codes and marks each entry as independent or not.
 * "Country" here means an entry marked independent; "region" is every other one.
 * This is the standard's own division, not a statement about anyone's status.
 */
export const COUNTRIES: readonly string[] = (
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT ' +
  'BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC ' +
  'EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HN HR HT HU ' +
  'ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI ' +
  'LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ ' +
  'NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PT PW PY QA RO RS RU RW SA ' +
  'SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO ' +
  'TR TT TV TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW'
).split(' ')
export const REGIONS: readonly string[] = (
  'AI AQ AS AW AX BL BM BQ BV CC CK CW CX EH FK FO GF GG GI GL GP GS GU HK HM ' +
  'IM IO JE KY MF MO MP MQ MS NC NF NU PF PM PN PR PS RE SH SJ SX TC TF TK TW ' +
  'UM VG VI WF YT'
).split(' ')
export const ISO_TOTAL = COUNTRIES.length + REGIONS.length

const countries = new Set(COUNTRIES)
const regions = new Set(REGIONS)

/** `other` holds what the map can show but ISO 3166-1 does not list (Kosovo, XK). */
export function sortByIso(codes: Iterable<string>) {
  const result = { countries: [] as string[], regions: [] as string[], other: [] as string[] }
  for (const c of codes)
    result[countries.has(c) ? 'countries' : regions.has(c) ? 'regions' : 'other'].push(c)
  return { ...result, total: result.countries.length + result.regions.length }
}

/** A flag emoji is the two letters of the code, each as a "regional indicator". Windows shows the letters. */
export const flagEmoji = (code: string) =>
  String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
