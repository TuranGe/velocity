<script>
  import { sessionDate } from '$lib/utils/display';
  import { isFocus } from '$lib/utils/modes';
  export let sessions;
</script>

<section class="panel">
  <h2>Recent sessions</h2>
  {#each sessions.slice(0, 5) as session}
    <div>
      <span class:rest={!isFocus(session.mode)}>{sessionDate(session.completed_at)}</span>
      <p class="muted">{session.mode.replaceAll('-', ' ')}, <strong>{Math.round(session.duration / 60)} min</strong></p>
    </div>
  {:else}
    <p class="muted">No sessions yet.</p>
  {/each}
</section>

<style>
  section { padding-bottom: 20px; }
  h2 { margin-bottom: 14px; }
  div { display: flex; justify-content: space-between; gap: 12px; min-height: 53px; align-items: center; border-top: 1px solid var(--line); }
  span { display: flex; gap: 12px; align-items: center; }
  span::before { content: ''; flex: none; width: 12px; height: 12px; border-radius: 50%; background: var(--focus); }
  .rest::before { background: var(--break); }
  div p { text-align: right; }
  p::first-letter { text-transform: uppercase; }
  strong { color: var(--ink); white-space: nowrap; }
  @media (max-width: 768px) { section { padding-bottom: 10px; } }
</style>
