/** In the order the menu shows them. Each needs a file in src/i18n and in src/legal. */
export const LANGUAGES = [
  'ja',
  'en',
  'zh-Hans',
  'zh-Hant',
  'ko',
  'es',
  'fr',
  'de',
  'pt-BR',
  'tr',
] as const
export type Language = (typeof LANGUAGES)[number]
export const FALLBACK: Language = 'en'

export const isLanguage = (v: unknown): v is Language => LANGUAGES.includes(v as Language)

/** The language we offer for one browser language tag, e.g. zh-TW, pt-PT or de-AT. */
function match(tag: string): Language | undefined {
  const [base, ...rest] = tag.toLowerCase().split('-')
  if (base === 'zh') {
    if (rest.includes('hans')) return 'zh-Hans'
    return ['hant', 'tw', 'hk', 'mo'].some((part) => rest.includes(part)) ? 'zh-Hant' : 'zh-Hans'
  }
  if (base === 'pt') return 'pt-BR'
  return LANGUAGES.find((l) => l === base)
}

/** Best match for an Accept-Language header. */
export function negotiate(header: string | null | undefined): Language {
  const wanted = (header ?? '')
    .split(',')
    .map((part) => {
      const [tag = '', ...params] = part.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      return { tag, q: q ? Number(q.slice(2)) || 0 : 1 }
    })
    .filter((w) => w.tag && w.q > 0)
    .sort((a, b) => b.q - a.q)
  for (const { tag } of wanted) {
    const hit = match(tag)
    if (hit) return hit
  }
  return FALLBACK
}
