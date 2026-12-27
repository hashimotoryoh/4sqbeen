import { COUNTRIES, REGIONS, type sortByIso } from '../../shared/iso.ts'
import type { Messages } from '../i18n/index.ts'

/** What the map shows, in words. */
export const mapLabel = (m: Messages, tally: ReturnType<typeof sortByIso>) =>
  `${m.world.label}: ${m.places.countries} ${tally.countries.length} / ${COUNTRIES.length}, ${m.places.regions} ${tally.regions.length} / ${REGIONS.length}`
