<script>
  import TeamDial from './TeamDial.svelte';
  export let title;
  export let busy = false;
</script>

<div class="page">
  <section class="panel stack">
    {#if busy}<div class="spinner"><TeamDial/></div>{/if}
    <div aria-live="polite"><h1>{title}</h1></div>
    <slot/>
  </section>
</div>

<style>
  .page { min-height: calc(100dvh - 90px - var(--bottom-space)); align-items: center; justify-content: center; text-align: center; }
  section { align-items: center; max-width: 100%; }
  h1 { text-wrap: balance; }
  .spinner { display: flex; animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
