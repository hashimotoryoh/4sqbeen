import type { Language } from '../../shared/languages.ts'
import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import ja from './ja.json'
import ko from './ko.json'
import ptBR from './pt-BR.json'
import tr from './tr.json'
import zhHans from './zh-Hans.json'
import zhHant from './zh-Hant.json'

export type Messages = typeof ja
/** Typed so that a missing key in any language fails the type check. */
export const messages: Record<Language, Messages> = {
  ja,
  en,
  'zh-Hans': zhHans,
  'zh-Hant': zhHant,
  ko,
  es,
  fr,
  de,
  'pt-BR': ptBR,
  tr,
}
