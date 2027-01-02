<script lang="ts">
  import { sortByIso } from '../../shared/iso.ts'
  import type { Language } from '../../shared/languages.ts'
  import type { Format } from '../../shared/share-image.ts'
  import type { Messages } from '../i18n/index.ts'
  import Icon from './Icon.svelte'
  import Modal from './Modal.svelte'

  let {
    lang,
    t,
    close,
    countries,
  }: { lang: Language; t: Messages['share']; close: string; countries: string[] } = $props()

  let open = $state(false)
  let format = $state<Format>('wide')
  let file = $state.raw<File>()
  let preview = $state<string>()
  let failed = $state(false)

  const total = $derived(sortByIso(countries).total)
  const text = $derived(t.text.replace('{count}', new Intl.NumberFormat(lang).format(total)))
  const canShare = $derived(
    file !== undefined && (navigator.canShare?.({ files: [file] }) ?? false),
  )

  async function png(shape: Format) {
    const { sharePng } = await import('../lib/share.ts')
    const image = await sharePng(countries, shape)
    return new File([image], `4sqbeen-${total}-${shape}.png`, { type: 'image/png' })
  }

  // Prepared as soon as the dialog opens: browsers only allow sharing straight from a click.
  $effect(() => {
    if (!open) return
    let stale = false
    let url: string | undefined
    file = undefined
    failed = false
    png(format)
      .then((made) => {
        if (stale) return
        file = made
        preview = url = URL.createObjectURL(made)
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
    await navigator.share({ files: [file], text }).catch(() => {})
  }
  const ACTION = 'btn btn-ghost h-auto flex-col gap-2 px-1 py-2 text-xs font-normal'
</script>

{#snippet action(icon: 'share' | 'save', name: string)}
  <span class="bg-base-200 rounded-full p-4"><Icon name={icon} class="size-6" /></span>
  {name}
{/snippet}

<button class="btn btn-primary" type="button" onclick={() => (open = true)}>
  <Icon name="share" />
  {t.button}
</button>
<Modal bind:open title={t.title} {close}>
  <div class="mt-4 flex h-56 items-center justify-center sm:h-72">
    {#if preview}
      <img class="border-base-300 max-h-full max-w-full border" src={preview} alt={t.previewAlt} />
    {:else if failed}
      <div role="alert" class="text-error text-sm">{t.failed}</div>
    {:else}
      <span class="loading loading-spinner" role="status" aria-label={t.preparing}></span>
    {/if}
  </div>
  <div role="radiogroup" aria-label={t.format} class="tabs tabs-box mx-auto mt-3 w-fit">
    {#each ['wide', 'square', 'story'] as const as f (f)}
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

  <div class="mt-4 grid grid-cols-2 gap-2">
    <button class={ACTION} type="button" disabled={!canShare} onclick={share}>
      {@render action('share', t.native)}
    </button>
    <a class={[ACTION, !preview && 'btn-disabled']} href={preview} download={file?.name}>
      {@render action('save', t.save)}
    </a>
  </div>
</Modal>
