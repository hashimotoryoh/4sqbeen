<script lang="ts">
  import { COUNTRIES, REGIONS, flagEmoji, type sortByIso } from '../../shared/iso.ts'
  import type { Language } from '../../shared/languages.ts'
  import type { Messages } from '../i18n/index.ts'
  import Modal from './Modal.svelte'

  let {
    tally,
    lang,
    t,
    onselect,
  }: {
    tally: ReturnType<typeof sortByIso>
    lang: Language
    t: Messages['places']
    onselect: (code: string) => void
  } = $props()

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
      .map((g) => ({
        ...g,
        places: g.codes
          .map((code) => ({ code, name: names.of(code) ?? code }))
          .sort((a, b) => order(a.name, b.name)),
      })),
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
        {g.places.length}{g.of ? ` / ${g.of}` : ''}
      </span>
    </h3>
    <ul class="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
      {#each g.places as { code, name } (code)}
        <li>
          <button
            class="link link-hover py-1 text-start"
            type="button"
            onclick={() => {
              open = false
              onselect(code)
            }}
          >
            <span aria-hidden="true">{flagEmoji(code)}</span>
            {name}
          </button>
        </li>
      {/each}
    </ul>
  {/each}
  <p class="mt-6 text-sm"><a class="link" href="/{lang}/terms/#places">{t.basisLink}</a></p>
</Modal>
