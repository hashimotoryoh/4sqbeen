<script lang="ts">
  import { COUNTRIES, REGIONS, sortByIso } from '../../shared/iso.ts'
  import type { Language } from '../../shared/languages.ts'
  import type { Messages } from '../i18n/index.ts'
  import PlaceList from './PlaceList.svelte'

  let {
    codes,
    lang,
    t,
    onselect,
  }: {
    codes: Iterable<string>
    lang: Language
    t: Messages['places']
    /** A place was chosen in the list. */ onselect: (code: string) => void
  } = $props()
  const tally = $derived(sortByIso(codes))
</script>

<div class="flex flex-wrap items-center gap-2">
  <div class="stats">
    {#each [[t.countries, tally.countries.length, COUNTRIES.length], [t.regions, tally.regions.length, REGIONS.length]] as const as [name, count, of] (name)}
      <div class="stat px-4 py-2">
        <div class="stat-title">{name}</div>
        <div class="stat-value tabular-nums">
          {count}<span class="text-base-content/70 text-lg font-normal"> / {of}</span>
        </div>
      </div>
    {/each}
  </div>
  <PlaceList {tally} {lang} {t} {onselect} />
</div>
