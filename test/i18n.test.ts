import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LANGUAGES, negotiate } from '../shared/languages.ts'
import { messages } from '../src/i18n/index.ts'

describe('language detection', () => {
  it.each([
    ['zh-CN', 'zh-Hans'],
    ['zh', 'zh-Hans'],
    ['zh-SG', 'zh-Hans'],
    ['zh-Hans-HK', 'zh-Hans'],
    ['zh-TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['zh-Hant-TW', 'zh-Hant'],
    ['pt-PT', 'pt-BR'],
    ['pt', 'pt-BR'],
    ['es-419', 'es'],
    ['de-AT, en;q=0.5', 'de'],
    ['ko-KR', 'ko'],
    ['tr', 'tr'],
    ['fr-CA', 'fr'],
    ['nl, sv;q=0.9', 'en'],
    ['', 'en'],
    ['eng', 'en'],
    ['*', 'en'],
  ])('%s → %s', (header, expected) => expect(negotiate(header)).toBe(expected))
  it.each(LANGUAGES)('recognises its own tag: %s', (l) => expect(negotiate(l)).toBe(l))
})

/** Every text with its path and the placeholders it contains. */
const shape = (value: object, path = ''): string[] =>
  Object.entries(value)
    .flatMap(([k, v]) =>
      typeof v === 'object'
        ? shape(v, `${path}${k}.`)
        : [`${path}${k} ${(String(v).match(/\{\w+\}|__\w+__/g) ?? []).sort()}`],
    )
    .sort()
/** Headings, bullets, table rows, links and code, in order. */
const outline = (lang: string, doc: string) =>
  readFileSync(`src/legal/${lang}/${doc}.md`, 'utf8').match(/^(## |- |\|)|\]\([^)]+\)|`[^`]+`/gm)

describe.each(LANGUAGES)('%s', (lang) => {
  it('has the same texts and placeholders as Japanese', () =>
    expect(shape(messages[lang])).toEqual(shape(messages.ja)))
  it.each(['terms', 'privacy'])('has the same %s outline as Japanese', (doc) => {
    expect(existsSync(`src/legal/${lang}/${doc}.md`)).toBe(true)
    expect(outline(lang, doc)).toEqual(outline('ja', doc))
  })
})
