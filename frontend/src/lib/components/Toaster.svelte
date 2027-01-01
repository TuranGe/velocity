<script>
  import { toast } from '$lib/stores/toast';
  const icons = {
    success: 'M4 12l5 5L20 6',
    error: 'M6 6l12 12M6 18L18 6',
    warn: 'M12 4v10m0 3v2',
    info: 'M12 10v8m0-14v2'
  };
</script>

<div class="toaster" aria-live="polite">
  {#each $toast as item (item.id)}
    <div class="toast">
      <svg width="24" height="24" stroke="currentColor" stroke-width="2.5" fill="none" aria-label={item.type} role="img">
        <path d={icons[item.type]}/>
      </svg>
      <span>{item.message}{item.code ? ' [' + item.code + ']' : ''}</span>
      {#if item.action}
        <button class="solid" on:click={() => { item.action.onClick(); toast.dismiss(item.id); }}>{item.action.label}</button>
      {/if}
      <button class="round" aria-label="Dismiss" on:click={() => toast.dismiss(item.id)}>
        <svg width="20" height="20" stroke="currentColor" stroke-width="2"><path d="M4 4l12 12M4 16L16 4"/></svg>
      </button>
    </div>
  {/each}
</div>

<style>
  .toaster {
    position: fixed;
    bottom: calc(var(--bottom-space) + 16px);
    right: 16px;
    width: min(400px, 100% - 32px);
    display: grid;
    gap: 8px;
    z-index: 9999;
  }
  .toast { display: flex; align-items: center; gap: 8px; padding: 12px; background: var(--panel); box-shadow: var(--shadow-md); border-radius: 18px; }
  span { flex: 1; overflow-wrap: anywhere; }
</style>
