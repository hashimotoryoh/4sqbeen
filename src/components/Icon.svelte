<script lang="ts">
  const PATHS = {
    share: 'M12 15V3m-4 4 4-4 4 4M8 11H5v10h14V11h-3',
    save: 'M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4',
  }
  let { name, class: className = 'size-5' }: { name: keyof typeof PATHS; class?: string } = $props()
</script>

<svg
  viewBox="0 0 24 24"
  class={className}
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={PATHS[name]} />
</svg>
