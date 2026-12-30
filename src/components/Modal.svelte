<script lang="ts">
  import type { Snippet } from 'svelte'
  let {
    open = $bindable(),
    title,
    close,
    children,
  }: { open: boolean; title: string; close: string; children: Snippet } = $props()
  let dialog: HTMLDialogElement
  const id = $props.id()
  $effect(() => {
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  })
</script>

<dialog
  bind:this={dialog}
  class="modal modal-bottom sm:modal-middle"
  aria-labelledby={id}
  onclose={() => (open = false)}
>
  <div class="modal-box sm:max-w-2xl">
    <!-- Closed by script: the page's security policy forbids forms, including method="dialog". -->
    <button
      class="btn btn-circle btn-ghost btn-sm absolute end-3 top-3"
      type="button"
      aria-label={close}
      onclick={() => dialog.close()}
    >
      ✕
    </button>
    <h2 {id} class="pe-8 text-lg font-bold">{title}</h2>
    {#if open}{@render children()}{/if}
  </div>
  <div class="modal-backdrop">
    <button type="button" tabindex="-1" onclick={() => dialog.close()}>{close}</button>
  </div>
</dialog>
