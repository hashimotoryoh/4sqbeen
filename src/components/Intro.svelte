<script lang="ts">
  import type { Language } from '../../shared/languages.ts'
  import type { Messages } from '../i18n/index.ts'
  import ConnectLink from './ConnectLink.svelte'

  let { open = $bindable(), lang, m }: { open: boolean; lang: Language; m: Messages } = $props()
  const t = $derived(m.home)
  /** The sentence with its two placeholders turned into links. */
  const agree = $derived(t.agree.split(/\{(terms|privacy)\}/))
  let dialog: HTMLDialogElement
  const id = $props.id()
  $effect(() => {
    if (open && !dialog.open) dialog.showModal()
  })
</script>

<!-- Always rendered, so the text is also in the HTML that search engines read. -->
<dialog
  bind:this={dialog}
  class="modal modal-bottom sm:modal-middle"
  aria-labelledby={id}
  onclose={() => (open = false)}
>
  <div class="modal-box sm:max-w-2xl">
    <div class="hero">
      <div class="hero-content px-0 py-6 text-center">
        <div>
          <h2 {id} class="text-3xl font-bold text-balance [word-break:auto-phrase] sm:text-4xl">
            {t.title}
          </h2>
          <p class="py-6 text-lg text-balance [word-break:auto-phrase]">{t.lead}</p>
          <ConnectLink
            {lang}
            label={t.start}
            busyLabel={t.starting}
            class="btn-primary sm:btn-lg h-auto min-h-12 py-2"
          />
          <p class="text-base-content/70 mt-6 text-sm text-balance">
            {#each agree as part, i (i)}{#if part === 'terms' || part === 'privacy'}<a
                  class="link"
                  href="/{lang}/{part}/"
                >
                  {m.legal[part]}
                </a>{:else}{part}{/if}{/each}
          </p>
        </div>
      </div>
    </div>
    <!-- Last, so the dialog opens with the main button focused. -->
    <button
      class="btn btn-circle btn-ghost btn-sm absolute end-3 top-3"
      type="button"
      aria-label={m.places.close}
      onclick={() => dialog.close()}
    >
      ✕
    </button>
  </div>
  <div class="modal-backdrop">
    <button type="button" tabindex="-1" onclick={() => dialog.close()}>{m.places.close}</button>
  </div>
</dialog>
