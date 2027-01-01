<script>
  import { onMount } from 'svelte';
  import Timer from '$lib/components/Timer.svelte';
  import TaskPanel from '$lib/components/TaskPanel.svelte';
  import ShortcutsOverlay from '$lib/components/ShortcutsOverlay.svelte';
  import { auth, userStats, fetchLeaderboard, fetchTeams, joinTeamByCode } from '$lib/stores/api';
  import { toast } from '$lib/stores/toast';
  import { timer } from '$lib/stores/timer';
  import { plural } from '$lib/utils/display';

  let rows = [];
  let teams = [];
  let rankStatus = 'Loading rankings…';
  let teamStatus = 'Loading teams…';
  let joining;
  let showShortcuts = false;
  $: user = $auth.user;
  $: sessions = user ? $userStats.totalSessions : $timer.completedSessions;
  $: minutes = user ? $userStats.totalMinutes : Math.floor($timer.totalFocusTime / 60);

  onMount(() => {
    const controller = new AbortController();
    loadRanks(controller.signal);
    loadTeams();
    return () => controller.abort();
  });

  async function loadRanks(signal) {
    try {
      const result = await fetchLeaderboard({ period: 'week', limit: 5, signal });
      rows = result.leaderboard.slice(0, 5);
      rankStatus = 'No sessions yet this week.';
      const account = user;
      if (!account || rows.some(row => row.id === account.id)) return;
      // The search also finds longer usernames that contain this one.
      const { leaderboard } = await fetchLeaderboard({ period: 'week', search: account.username, limit: 100, signal });
      const mine = leaderboard.find(row => row.id === account.id);
      if (mine) rows = [...rows, mine];
    } catch {
      rankStatus = 'Rankings are unavailable.';
    }
  }

  async function loadTeams() {
    try {
      const result = await fetchTeams({ limit: 5 });
      teams = result.teams.slice(0, 5);
      teamStatus = 'No teams yet.';
    } catch {
      teamStatus = 'Teams are unavailable.';
    }
  }

  async function join(team) {
    joining = team.id;
    try {
      await joinTeamByCode(team.invite_code);
      toast.success(`Joined “${team.name}”!`);
      await loadTeams();
    } catch (error) {
      toast.error(error.message);
    } finally {
      joining = null;
    }
  }

  function guide(event) {
    if (event.key !== '?' || event.repeat || event.target.closest?.('input, textarea, [contenteditable]')) return;
    if (showShortcuts || !document.querySelector('dialog[open]')) showShortcuts = !showShortcuts;
  }
</script>

<svelte:head><title>Velocity — Developer Focus Timer</title></svelte:head>
<svelte:window on:keydown={guide}/>

<div class="home">
  <div class="workspace">
    <Timer/>
    <TaskPanel/>
  </div>
  <section aria-label="Community">
    <div class="ranks">
      <header>
        <h2>This week</h2>
        <a href="/leaderboard">Full leaderboard</a>
      </header>
      <ol>
        {#each rows as row (row.id)}
          <li class:mine={row.id === user?.id}>
            <strong>{row.rank ?? '–'}</strong>
            <span class="name">
              {row.username}{row.id === user?.id ? ', you' : ''}
              <i style:width="{100 * row.sessions / Math.max(1, rows[0].sessions)}%"></i>
            </span>
            <span>{row.sessions} {plural(row.sessions, 'session')}, {(row.total_seconds / 3600).toFixed(1)} h</span>
          </li>
        {:else}
          <li class="status">{rankStatus}</li>
        {/each}
      </ol>
    </div>
    <div class="teams">
      <header>
        <h2>Teams</h2>
        <a href="/teams">All teams</a>
      </header>
      <ul>
        {#each teams as team (team.id)}
          <li>
            <div>
              <h3>{team.name}</h3>
              <span class="category">{team.category}</span>, {team.member_count} {plural(team.member_count, 'member')}
            </div>
            {#if user && team.members?.some(member => member.id === user.id)}
              <span>Joined</span>
            {:else if team.invite_only}
              <span class="invite">
                <svg aria-hidden="true" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6">
                  <rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/>
                </svg>
                Invite only
              </span>
            {:else if user}
              <button disabled={joining != null} on:click={() => join(team)}>{joining === team.id ? 'Joining…' : 'Join'}</button>
            {/if}
          </li>
        {:else}
          <li class="status">{teamStatus}</li>
        {/each}
      </ul>
    </div>
  </section>
  <footer>
    <span>{sessions} {plural(sessions, 'session')} · {minutes} {plural(minutes, 'minute')}</span>
    <button on:click={() => showShortcuts = true}>Keyboard shortcuts</button>
    <a href="https://github.com/TuranGe/velocity">GitHub</a>
  </footer>
</div>

<ShortcutsOverlay bind:show={showShortcuts}/>

<style>
  .home {
    display: grid;
    grid-template: auto 1fr auto / 100%; /* on tall screens the dark band reaches the bottom */
    min-height: calc(100dvh - 84px - var(--bottom-space));
    font-weight: 500;
    line-height: 1.5;
  }
  .workspace {
    display: grid;
    align-items: center;
    grid-template-columns: minmax(0, 640fr) minmax(0, 584fr);
    margin: 0 var(--gutter);
    padding: 20px 0 72px;
    gap: min(5vw, 72px);
  }
  section, footer {
    background: var(--band);
    color: var(--band-muted);
    padding: 56px var(--gutter) 64px;
    display: flex;
    flex-wrap: wrap;
    gap: 48px 88px;
    overflow-wrap: anywhere;
  }
  .ranks { flex: 1 1 460px; min-width: 0; }
  .teams { flex: 1 1 380px; min-width: 0; }
  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 18px;
  }
  h2 { font-size: 30px; line-height: 1.1; }
  h2, h3, .name, a, button { color: var(--band-ink); }
  a, footer button { display: inline-flex; min-height: 44px; align-items: center; text-decoration: underline; }
  a:hover, button:hover { color: #ff986d; }
  ol, ul { list-style: none; }
  ol { display: grid; gap: 6px; }
  ol li {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;
    min-height: 52px;
  }
  ol .status { display: block; }
  .name { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; font-weight: 600; }
  i { height: 6px; border-radius: 3px; background: #7c7f77; }
  .mine i { background: var(--focus); }
  .mine strong { color: var(--focus); }
  :is(section, footer) :focus-visible { outline-color: var(--band-ink) !important; }
  ul li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    min-height: 69px;
    border-top: 1px solid var(--band-line);
  }
  h3 { font-size: 18px; font-weight: 600; }
  .category { text-transform: capitalize; }
  .invite { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
  li button { padding: 0 22px; border: 1.5px solid var(--field-border); border-radius: 22px; font-weight: 600; }
  footer { padding-block: 16px 24px; align-items: center; gap: 8px 24px; border-top: 1px solid var(--band-line); }
  footer span { margin-right: auto; }
  @media (max-width: 960px) {
    .workspace { width: 100%; max-width: 640px; margin: auto; grid-template-columns: 100%; gap: 32px; }
  }
  @media (max-width: 768px) {
    .workspace { width: calc(100% - 32px); padding: 8px 0 36px; gap: 14px; }
    section, footer { padding-inline: 20px; }
    section { padding-block: 36px; gap: 32px; }
    ol li { gap: 8px; grid-template-columns: 22px minmax(0, 1fr) auto; font-size: 14px; }
    h2 { font-size: 24px; }
  }
</style>
