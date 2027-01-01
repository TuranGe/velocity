<script>
  export let value;
  export let label;
  let input;
</script>

<div class="search-field">
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
    <circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>
  </svg>
  <input bind:this={input} bind:value aria-label={label} placeholder={label} maxlength="40"/>
  {#if value}
    <button aria-label="Clear search" on:click={() => { value = ''; input.focus(); }}>
      <svg width="18" height="18" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 3l12 12M3 15L15 3"/></svg>
    </button>
  {/if}
</div>
