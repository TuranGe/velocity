<script>
  import { toast } from '$lib/stores/toast';
  import { inviteLink } from '$lib/utils/invite';
  export let code;
  export let compact = false;

  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteLink(location.origin, code));
      toast.success('Invite link copied!');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  }
</script>

<button class:compact aria-label="Copy invite link, code {code}" on:click={copy}>
  <span>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19"/>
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
