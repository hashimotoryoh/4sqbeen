<script lang="ts">
  import type { Language } from '../../shared/languages.ts'

  let {
    lang,
    label,
    busyLabel,
    class: className = '',
  }: { lang: Language; label: string; busyLabel: string; class?: string } = $props()
  let busy = $state(false)
</script>

<a
  class={['btn', className, busy && 'btn-disabled']}
  aria-disabled={busy}
  href="/api/login?lang={lang}"
  onclick={(e) => {
    // Foursquare can take a while to answer; a second click would spend its quota twice.
    if (busy) e.preventDefault()
    busy = true
  }}
>
  {busy ? busyLabel : label}
</a>
