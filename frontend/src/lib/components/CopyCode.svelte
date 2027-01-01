<script>
  import { toast } from '$lib/stores/toast';
  export let code;
  export let compact = false;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Invite code copied!');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  }
</script>

<button class:compact aria-label="Copy invite code {code}" on:click={copy}>
  <span>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <rect x="9" y="9" width="12" height="12" rx="2"/><path d="M15 9V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h4"/>
    </svg>
  </span>
  {code}
</button>

<style>
  button { display: flex; align-items: center; gap: 8px; color: var(--muted); letter-spacing: 1px; overflow-wrap: anywhere; }
  span { display: grid; place-items: center; flex: none; }
  .compact {
    width: 100%;
    flex-direction: row-reverse;
    justify-content: space-between;
    padding: 8px 8px 8px 20px;
    margin-top: 8px;
    background: var(--dial);
    color: var(--marks);
    font-size: 20px;
    font-weight: 700;
    letter-spacing: 2px;
    border-radius: 28px;
  }
  .compact span { width: 44px; height: 44px; border-radius: 50%; background: var(--focus); color: var(--on-accent); }
</style>
