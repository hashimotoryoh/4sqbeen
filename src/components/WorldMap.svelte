<script lang="ts">
  import { select } from 'd3-selection'
  import { untrack } from 'svelte'
  import 'd3-transition' // adds selection.transition()
  import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom'
  import world from '../data/map.json'
  import type { Language } from '../../shared/languages.ts'
  import type { Messages } from '../i18n/index.ts'

  interface Place {
    d?: string
    p?: number[]
  }
  let {
    visited,
    label,
    lang,
    t,
  }: { visited: ReadonlySet<string>; label: string; lang: Language; t: Messages['world'] } =
    $props()

  const MAX_ZOOM = 12
  const places = Object.entries(world.countries as Record<string, Place>)
  // svelte-ignore state_referenced_locally
  const names = new Intl.DisplayNames(lang, { type: 'region' })

  let frame: HTMLDivElement
  let width = $state(0)
  let height = $state(0)
  /** x, y in screen pixels; k in pixels per map unit. */
  let view = $state.raw({ x: 0, y: 0, k: 1 })
  let tip = $state.raw<{ name: string; x: number; y: number }>()
  let behavior: ZoomBehavior<HTMLDivElement, unknown>

  /** The world never gets narrower than the frame, so two copies always cover it. */
  const fit = $derived(width / world.width)
  const span = $derived(world.width * view.k)
  const offset = $derived((((view.x % span) + span) % span) - span)

  /** Sideways is endless; up and down stops at the poles, or centres a world shorter than the frame. */
  function place(x: number, y: number, k: number) {
    const spare = height - world.height * k
    return zoomIdentity
      .translate(x, spare >= 0 ? spare / 2 : Math.min(0, Math.max(spare, y)))
      .scale(k)
  }

  $effect(() => {
    behavior = zoom<HTMLDivElement, unknown>()
      .extent(() => [
        [0, 0],
        [width, height],
      ])
      .constrain((next) => place(next.x, next.y, next.k))
      .on('zoom', ({ transform }) => {
        view = { x: transform.x, y: transform.y, k: transform.k }
        tip = undefined
      })
      // A drag, pinch or wheel takes over from the buttons.
      .on('start', ({ sourceEvent }) => {
        if (sourceEvent) goal = undefined
      })
    const selection = select(frame).call(behavior)
    return () => void selection.on('.zoom', null)
  })

  // First layout, and later changes of size: keep the same place in the middle.
  let before: { fit: number; width: number; height: number } | undefined
  $effect(() => {
    if (!width || !height) return
    const now = { fit, width, height }
    // Only a change of size may run this. It moves the view, so it must not also depend on it.
    untrack(() => {
      behavior.scaleExtent([now.fit, now.fit * MAX_ZOOM])
      const old = before
      before = now
      if (!old) return reset(false)
      const k = Math.max(now.fit, (view.k / old.fit) * now.fit)
      const x = now.width / 2 - ((old.width / 2 - view.x) / view.k) * k
      const y = now.height / 2 - ((old.height / 2 - view.y) / view.k) * k
      behavior.transform(select(frame), place(x, y, k))
    })
  })

  const animate = () => !matchMedia('(prefers-reduced-motion: reduce)').matches
  function reset(smooth = true) {
    // Slightly north of the equator, where most land is.
    goal = undefined
    const target = place(0, height / 2 - world.height * 0.41 * fit, fit)
    if (smooth && animate())
      select(frame).transition().duration(350).call(behavior.transform, target)
    else behavior.transform(select(frame), target)
  }
  /** Where the buttons are heading, so quick presses add up instead of cutting each other short. */
  let goal: number | undefined
  function scale(by: number) {
    const next = Math.min(fit * MAX_ZOOM, Math.max(fit, (goal ?? view.k) * by))
    goal = next
    if (animate())
      select(frame)
        .transition()
        .duration(250)
        .on('end', () => (goal = undefined))
        .call(behavior.scaleTo, next)
    else behavior.scaleTo(select(frame), next)
  }

  function point(e: PointerEvent | MouseEvent) {
    const code = e.target instanceof Element ? e.target.getAttribute('data-place') : null
    if (!code) return void (tip = undefined)
    const box = frame.getBoundingClientRect()
    tip = { name: names.of(code) ?? code, x: e.clientX - box.left, y: e.clientY - box.top }
  }
</script>

<div
  class="bg-base-300 relative size-full overflow-hidden"
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  <!-- Names are also in the list dialog, for keyboards and screen readers. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    bind:this={frame}
    class="size-full cursor-grab touch-none select-none active:cursor-grabbing"
    onpointermove={(e) => e.pointerType === 'mouse' && e.buttons === 0 && point(e)}
    onpointerleave={() => (tip = undefined)}
    onclick={point}
  >
    {#if width > 0}
      <!-- Two worlds side by side. Dragging only slides this picture; it is redrawn when the scale changes. -->
      <svg
        class="stroke-base-content/30 absolute start-0 top-0 max-w-none will-change-transform"
        role="img"
        aria-label={label}
        viewBox="0 0 {world.width * 2} {world.height}"
        width={span * 2}
        height={world.height * view.k}
        stroke-width={0.6 / view.k}
        style:transform="translate({offset}px, {view.y}px)"
      >
        {#each [0, 1] as copy (copy)}
          <g transform="translate({copy * world.width} 0)">
            <path class="fill-base-100" d={world.extras} />
            {#each places as [code, c] (code)}
              {#if c.d}
                <path
                  data-place={code}
                  class={[
                    'transition-[fill] duration-700 motion-reduce:transition-none',
                    visited.has(code)
                      ? 'fill-primary stroke-primary-content/60 hover:fill-primary/80'
                      : 'fill-base-100 hover:fill-base-200',
                    // Hides the line where the edges of the map meet.
                    code === 'AQ' && 'stroke-none',
                  ]}
                  d={c.d}
                />
              {/if}
            {/each}
            <!-- Places too small to see get a dot, drawn last so land never hides it. -->
            {#each places as [code, c] (code)}
              {#if c.p && visited.has(code)}
                <circle
                  data-place={code}
                  class="fill-primary stroke-base-100 transition-opacity duration-700 motion-reduce:transition-none starting:opacity-0"
                  cx={c.p[0]}
                  cy={c.p[1]}
                  r={5 / view.k}
                  stroke-width={1.5 / view.k}
                />
              {/if}
            {/each}
          </g>
        {/each}
      </svg>
    {/if}
  </div>

  {#if tip}
    <div
      class={[
        'tooltip tooltip-open pointer-events-none absolute size-0',
        tip.y < 48 ? 'tooltip-bottom' : 'tooltip-top',
        tip.x < 90 ? 'tooltip-start' : tip.x > width - 90 ? 'tooltip-end' : '',
      ]}
      data-tip={tip.name}
      style:left="{tip.x}px"
      style:top="{tip.y + (tip.y < 48 ? 14 : -4)}px"
    ></div>
  {/if}

  <div class="join join-vertical absolute end-3 top-3 shadow-sm">
    <button
      class="btn btn-square join-item text-lg"
      type="button"
      aria-label={t.zoomIn}
      disabled={view.k >= fit * MAX_ZOOM * 0.999}
      onclick={() => scale(2)}
    >
      +
    </button>
    <button
      class="btn btn-square join-item text-lg"
      type="button"
      aria-label={t.zoomOut}
      disabled={view.k <= fit * 1.001}
      onclick={() => scale(0.5)}
    >
      −
    </button>
    <button
      class="btn btn-square join-item"
      type="button"
      aria-label={t.reset}
      onclick={() => reset()}
    >
      <svg
        viewBox="0 0 24 24"
        class="size-4"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      </svg>
    </button>
  </div>
  <p
    class="bg-base-100/80 text-base-content/80 absolute start-0 bottom-0 rounded-se px-2 py-0.5 text-xs"
  >
    Powered by Foursquare
  </p>
</div>
