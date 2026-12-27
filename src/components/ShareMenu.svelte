<script lang="ts">
  import { sortByIso } from '../../shared/iso.ts'
  import type { Language } from '../../shared/languages.ts'
  import { encodeShare } from '../../shared/share-code.ts'
  import type { Messages } from '../i18n/index.ts'
  import Modal from './Modal.svelte'

  let {
    lang,
    t,
    close,
    countries,
  }: { lang: Language; t: Messages['share']; close: string; countries: string[] } = $props()

  let open = $state(false)
  let format = $state<'wide' | 'square'>('wide')
  let file = $state.raw<File>()
  let preview = $state<string>()
  let failed = $state(false)
  let copy = $state<'copied' | 'copyFailed'>()

  const total = $derived(sortByIso(countries).total)
  const code = $derived(encodeShare(countries))
  const link = $derived(code ? `${location.origin}/s/${code}?l=${lang}` : null)
  const text = $derived(t.text.replace('{count}', new Intl.NumberFormat(lang).format(total)))
  const canShare = $derived(
    file !== undefined && (navigator.canShare?.({ files: [file] }) ?? false),
  )

  // Prepared as soon as the dialog opens: browsers only allow sharing straight from a click.
  $effect(() => {
    if (!open) return
    const wanted = format
    let stale = false
    let url: string | undefined
    file = undefined
    failed = false
    import('../lib/share.ts')
      .then(({ sharePng }) => sharePng(countries, wanted))
      .then((png) => {
        if (stale) return
        file = new File([png], `4sqbeen-${total}-${wanted}.png`, { type: 'image/png' })
        preview = url = URL.createObjectURL(file)
      })
      .catch(() => {
        if (!stale) failed = true
      })
    return () => {
      stale = true
      preview = undefined
      if (url) URL.revokeObjectURL(url)
    }
  })

  async function share() {
    if (!file) return
    // Only the image and a sentence: the personal link is left out unless chosen below.
    await navigator.share({ files: [file], text }).catch(() => {})
  }
  async function copyLink() {
    if (!link) return
    copy = await navigator.clipboard.writeText(link).then(
      () => 'copied' as const,
      () => 'copyFailed' as const,
    )
  }
  const intent = (base: string, params: Record<string, string>) =>
    `${base}?${new URLSearchParams(params)}`
</script>

<button
  class="btn btn-primary"
  type="button"
  onclick={() => {
    copy = undefined
    open = true
  }}
>
  {t.button}
</button>
<Modal bind:open title={t.title} {close}>
  <div class="mt-4 flex h-56 items-center justify-center sm:h-72">
    {#if preview}
      <img class="border-base-300 max-h-full max-w-full border" src={preview} alt={t.previewAlt} />
    {:else if failed}
      <div role="alert" class="alert alert-error">{t.failed}</div>
    {:else}
      <span class="loading loading-spinner" role="status" aria-label={t.preparing}></span>
    {/if}
  </div>
  <div role="radiogroup" aria-label={t.format} class="tabs tabs-box mx-auto mt-3 w-fit">
    {#each ['wide', 'square'] as const as f (f)}
      <input
        type="radio"
        name="format"
        class="tab"
        aria-label={t[f]}
        value={f}
        bind:group={format}
      />
    {/each}
  </div>

  <div class="mt-4 grid gap-2 sm:grid-cols-2">
    {#if canShare}<button class="btn btn-primary sm:col-span-2" type="button" onclick={share}>
        {t.native}
      </button>{/if}
    <a class={['btn', !preview && 'btn-disabled']} href={preview} download={file?.name}>{t.save}</a>
    {#if link}
      <button class="btn" type="button" onclick={copyLink}>
        {copy === 'copied' ? t.copied : t.copy}
      </button>
      <a
        class="btn"
        href={intent('https://x.com/intent/post', { text, url: link })}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t.x}
      </a>
      <a
        class="btn"
        href={intent('https://www.facebook.com/sharer/sharer.php', { u: link })}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t.facebook}
      </a>
    {/if}
  </div>
  <p class="sr-only" role="status">{copy ? t[copy] : ''}</p>
  {#if copy === 'copyFailed'}<p class="mt-2 text-sm">
      {t.copyFailed} <span class="break-all select-all">{link}</span>
    </p>{/if}
  <p class="text-base-content/70 mt-4 text-sm">
    {#if !canShare}{t.instagram}{/if}
    {t.linkNote}
  </p>
</Modal>
