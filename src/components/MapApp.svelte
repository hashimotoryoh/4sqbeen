<script lang="ts">
  import { onMount } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import type { Language } from '../../shared/languages.ts'
  import type { StreamEvent } from '../../shared/events.ts'
  import type { Messages } from '../i18n/index.ts'
  import { canFetch, type SavedMap } from '../../shared/saved-map.ts'
  import { sortByIso } from '../../shared/iso.ts'
  import { mapLabel } from '../lib/label.ts'
  import { readEvents } from '../lib/stream.ts'
  import { keepSavedMap, readSavedMap, saveMap, storeMap } from '../lib/saved-map.ts'
  import ConnectLink from './ConnectLink.svelte'
  import Intro from './Intro.svelte'
  import PlaceStats from './PlaceStats.svelte'
  import ShareMenu from './ShareMenu.svelte'
  import WorldMap from './WorldMap.svelte'

  let { lang, m }: { lang: Language; m: Messages } = $props()
  const t = $derived(m.map)

  type Failure = keyof Messages['map']['errors']
  let map: WorldMap
  const visited = new SvelteSet<string>()
  let queue = $state<string[]>([])
  let progress = $state<{ fetched: number; total: number }>()
  let result = $state<Extract<StreamEvent, { type: 'done' }>>()
  let failure = $state<Failure>()
  let saved = $state.raw<SavedMap | null>(null)
  let loading = $state(false)
  let intro = $state(false)
  /** False in the prebuilt HTML, which cannot know whether this visitor has a map. */
  let ready = $state(false)

  // Hold the final message until the last queued country is on the map.
  const finished = $derived(result !== undefined && queue.length === 0)
  const busy = $derived(loading || queue.length > 0)
  // svelte-ignore state_referenced_locally
  const number = new Intl.NumberFormat(lang)
  const fill = (text: string, values: Record<string, number>) =>
    text.replace(/\{(\w+)\}/g, (_, k: string) => number.format(values[k] ?? 0))

  async function load(code: string, state: string, signal: AbortSignal) {
    const found: string[] = []
    const earlier = saved?.countries ?? []
    loading = true
    try {
      const res = await fetch('/api/checkins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, state }),
        signal,
      })
      if (!res.body || !res.headers.get('Content-Type')?.includes('json')) failure = 'upstream'
      else
        for await (const event of readEvents(res.body)) {
          if (event.type === 'progress') {
            progress = event
            found.push(...event.countries)
            queue.push(...event.countries)
            // Kept as it goes: leaving the page now must not lose what was found.
            if (event.countries.length > 0)
              storeMap({ countries: [...earlier, ...found], complete: false })
          } else if (event.type === 'done') result = event
          else failure = event.kind
        }
      // A stream that ends without a verdict was cut off.
      if (!result && !failure) failure = 'network'
    } catch {
      if (signal.aborted) return
      failure = 'network'
    }
    const complete = result !== undefined && result.fetched >= result.total
    if (complete) for (const c of visited) if (!found.includes(c)) visited.delete(c)
    // An unfinished retry only adds to what an earlier one found.
    const countries = complete ? found : [...earlier, ...found]
    saved = saveMap({ countries, complete })
    loading = false
  }

  onMount(() => {
    const params = new URLSearchParams(location.hash.slice(1))
    const code = params.get('code')
    // Take the one-time code out of the address bar and history at once.
    if (code || params.has('error')) history.replaceState(null, '', location.pathname)

    saved = readSavedMap()
    if (saved) {
      for (const c of saved.countries) visited.add(c)
      // A read saves the map itself; a late answer to this one would bring the old map back.
      if (!code) keepSavedMap()
    }
    const abort = new AbortController()
    if (canFetch(saved)) {
      if (code) load(code, params.get('state') ?? '', abort.signal)
      else if (params.has('error')) failure = 'denied'
      else intro = !saved
    }
    ready = true

    // One page can bring many countries; reveal them one after another.
    const timer = setInterval(() => {
      const next = queue.shift()
      if (next) visited.add(next)
    }, 120)
    return () => {
      abort.abort()
      clearInterval(timer)
    }
  })
</script>

<h1 class="sr-only">{m.home.title}</h1>
<Intro bind:open={intro} {lang} {m} />
<div class="min-h-0 flex-1">
  <WorldMap bind:this={map} {visited} label={mapLabel(m, sortByIso(visited))} {lang} t={m.world} />
</div>
<section class="bg-base-100 flex flex-wrap items-center gap-x-6 gap-y-3 p-3 sm:px-6">
  {#if !failure || visited.size > 0}<PlaceStats
      codes={visited}
      {lang}
      t={m.places}
      onselect={(code) => map.focus(code)}
    />{/if}

  <div class="min-w-60 flex-1">
    {#if failure}
      <p role="alert" class="text-error text-sm">{t.errors[failure]}</p>
    {:else if finished && result}
      <div role="status" class="text-sm">
        {#if result.total === 0}
          <p>{t.empty}</p>
        {:else if result.fetched < result.total}
          <p>
            {fill(t.partial, { fetched: result.fetched, total: result.total })}
          </p>
        {:else}
          <p>{fill(t.done, { total: result.total })}</p>
        {/if}
        {#if result.withoutCountry > 0}<p>
            {fill(t.withoutCountry, { count: result.withoutCountry })}
          </p>{/if}
      </div>
    {:else if busy}
      <p role="status" class="text-sm">{progress ? t.reading : t.connecting}</p>
      <progress
        class="progress progress-primary"
        aria-label={t.reading}
        max={progress?.total}
        value={progress?.fetched}
      ></progress>
      {#if progress}<p class="text-base-content/70 text-sm tabular-nums">
          {fill(t.progress, { ...progress })}
        </p>{/if}
    {:else if saved && !saved.complete}
      <p role="status" class="text-sm">{t.incomplete}</p>
    {/if}
  </div>

  {#if ready && !busy}
    <div class="flex flex-wrap gap-2">
      {#if canFetch(saved)}
        {#if saved || failure || result}
          <ConnectLink {lang} label={t.again} busyLabel={m.home.starting} />
        {:else}
          <button class="btn btn-primary" type="button" onclick={() => (intro = true)}>
            {m.home.start}
          </button>
        {/if}
      {/if}
      {#if visited.size > 0}<ShareMenu
          {lang}
          t={m.share}
          close={m.places.close}
          countries={[...visited]}
        />{/if}
    </div>
  {/if}
</section>

<svelte:window onpageshow={(e) => e.persisted && location.reload()} />
