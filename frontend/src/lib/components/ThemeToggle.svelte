<script>
  import { theme } from '$lib/stores/theme';
  export let toggle;
  $: label = $theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
</script>

<button class="round" on:click={toggle} aria-label={label} title={label}>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
    {#if $theme === 'dark'}
      <circle cx="12" cy="12" r="5"/>
      <path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4"/>
    {:else}
      <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>
    {/if}
  </svg>
</button>
