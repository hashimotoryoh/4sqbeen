<script lang="ts">
  import { sortByIso } from '../../shared/iso.ts'
  import type { Language } from '../../shared/languages.ts'
  import { decodeShare } from '../../shared/share-code.ts'
  import type { Messages } from '../i18n/index.ts'
  import { mapLabel } from '../lib/label.ts'
  import PlaceStats from './PlaceStats.svelte'
  import WorldMap from './WorldMap.svelte'

  let { lang, m }: { lang: Language; m: Messages } = $props()
  let map: WorldMap
  const codes = decodeShare(location.pathname.split('/')[2] ?? '') ?? []
</script>

<h1 class="sr-only">{m.shared.title}</h1>
<div class="min-h-0 flex-1">
  <WorldMap
    bind:this={map}
    visited={new Set(codes)}
    label={mapLabel(m, sortByIso(codes))}
    {lang}
    t={m.world}
  />
</div>
<section class="bg-base-100 flex flex-wrap items-center justify-between gap-3 p-3 sm:px-6">
  {#if codes.length > 0}
    <PlaceStats {codes} {lang} t={m.places} onselect={(code) => map.focus(code)} />
  {:else}
    <div role="alert" class="text-error text-sm">{m.shared.invalid}</div>
  {/if}
  <a class="btn btn-primary" href="/{lang}/">{m.shared.cta}</a>
</section>
