<script lang="ts">
  import { onMount } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import type { Language } from '../../shared/languages.ts'
  import type { StreamEvent } from '../../shared/events.ts'
  import type { Messages } from '../i18n/index.ts'
  import { sortByIso } from '../../shared/iso.ts'
  import { mapLabel } from '../lib/label.ts'
  import { readEvents } from '../lib/stream.ts'
  import PlaceStats from './PlaceStats.svelte'
  import ShareMenu from './ShareMenu.svelte'
  import WorldMap from './WorldMap.svelte'

  let { lang, m }: { lang: Language; m: Messages } = $props()
  const t = $derived(m.map)

  type Failure = keyof Messages['map']['errors']
  const visited = new SvelteSet<string>()
  let queue = $state<string[]>([])
  let progress = $state<{ fetched: number; total: number }>()
  let result = $state<Extract<StreamEvent, { type: 'done' }>>()
  let failure = $state<Failure>()
  let starting = $state(false)

  // Hold the final message until the last queued country is on the map.
  const finished = $derived(result !== undefined && queue.length === 0)
  // svelte-ignore state_referenced_locally
  const number = new Intl.NumberFormat(lang)
  const fill = (text: string, values: Record<string, number>) =>
    text.replace(/\{(\w+)\}/g, (_, k: string) => number.format(values[k] ?? 0))

  async function load(code: string, state: string, signal: AbortSignal) {
    try {
      const res = await fetch('/api/checkins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, state }),
        signal,
      })
      if (!res.body || !res.headers.get('Content-Type')?.includes('json')) {
        failure = 'upstream'
        return
      }
      for await (const event of readEvents(res.body)) {
        if (event.type === 'progress') {
          progress = event
          queue.push(...event.countries)
        } else if (event.type === 'done') result = event
        else failure = event.kind
      }
      // A stream that ends without a verdict was cut off.
      if (!result && !failure) failure = 'network'
    } catch {
      if (!signal.aborted) failure = 'network'
    }
  }

  onMount(() => {
    const params = new URLSearchParams(location.hash.slice(1))
    // Take the one-time code out of the address bar and history at once.
    history.replaceState(null, '', location.pathname)
    const abort = new AbortController()
    const code = params.get('code')
    if (code) load(code, params.get('state') ?? '', abort.signal)
    else failure = params.has('error') ? 'denied' : 'no_code'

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

<h1 class="sr-only">{t.title}</h1>
<div class="min-h-0 flex-1">
  <WorldMap {visited} label={mapLabel(m, sortByIso(visited))} {lang} t={m.world} />
</div>
<section class="bg-base-100 flex flex-wrap items-center gap-x-6 gap-y-3 p-3 sm:px-6">
  {#if !failure || visited.size > 0}<PlaceStats codes={visited} {lang} t={m.places} />{/if}

  <div class="min-w-60 flex-1">
    {#if failure}
      <div role="alert" class="alert alert-error">
        <p>
          {t.errors[failure]}{#if visited.size > 0}<br />{t.kept}{/if}
        </p>
      </div>
    {:else if finished && result}
      <div role="status" class="text-sm">
        {#if result.total === 0}
          <p>{t.empty}</p>
        {:else if result.fetched < result.total}
          <p class="alert alert-warning">
            {fill(t.partial, { fetched: result.fetched, total: result.total })}
          </p>
        {:else}
          <p>{fill(t.done, { total: result.total })}</p>
        {/if}
        {#if result.withoutCountry > 0}<p>
            {fill(t.withoutCountry, { count: result.withoutCountry })}
          </p>{/if}
      </div>
    {:else}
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
    {/if}
  </div>

  {#if failure || finished}
    <div class="flex flex-wrap gap-2">
      <a
        class={['btn', starting && 'btn-disabled']}
        aria-disabled={starting}
        href="/api/login?lang={lang}"
        onclick={(e) => {
          // A second click would spend Foursquare's quota twice.
          if (starting) e.preventDefault()
          starting = true
        }}
      >
        {t.again}
      </a>
      {#if finished && visited.size > 0}<ShareMenu
          {lang}
          t={m.share}
          close={m.places.close}
          countries={[...visited]}
        />{/if}
    </div>
  {/if}
</section>

<svelte:window onpageshow={(e) => e.persisted && location.reload()} />
