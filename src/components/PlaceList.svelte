<script lang="ts">
  import { COUNTRIES, REGIONS, type sortByIso } from '../../shared/iso.ts'
  import type { Language } from '../../shared/languages.ts'
  import type { Messages } from '../i18n/index.ts'
  import Modal from './Modal.svelte'

  let {
    tally,
    lang,
    t,
  }: { tally: ReturnType<typeof sortByIso>; lang: Language; t: Messages['places'] } = $props()

  let open = $state(false)
  // svelte-ignore state_referenced_locally
  const names = new Intl.DisplayNames(lang, { type: 'region' })
  // svelte-ignore state_referenced_locally
  const order = new Intl.Collator(lang).compare
  const groups = $derived(
    [
      { title: t.countries, of: COUNTRIES.length, codes: tally.countries },
      { title: t.regions, of: REGIONS.length, codes: tally.regions },
      { title: t.other, of: null, codes: tally.other },
    ]
      .filter((g) => g.codes.length > 0)
      .map((g) => ({ ...g, names: g.codes.map((c) => names.of(c) ?? c).sort(order) })),
  )
</script>

<button class="btn" type="button" disabled={groups.length === 0} onclick={() => (open = true)}>
  {t.list}
</button>
<Modal bind:open title={t.title} close={t.close}>
  {#each groups as g (g.title)}
    <h3 class="mt-4 font-bold">
      {g.title}
      <span class="badge badge-primary tabular-nums">
        {g.names.length}{g.of ? ` / ${g.of}` : ''}
      </span>
    </h3>
    <ul class="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
      {#each g.names as name (name)}<li>{name}</li>{/each}
    </ul>
  {/each}
  <p class="text-base-content/70 mt-6 text-sm">{t.basis}</p>
</Modal>
