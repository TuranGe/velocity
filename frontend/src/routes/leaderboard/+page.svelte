<script>
  import { onMount } from 'svelte';
  import { auth, fetchLeaderboard } from '$lib/stores/api';
  import { rankMessage, rulerScale, plural } from '$lib/utils/display';
  import UserAvatar from '$lib/components/UserAvatar.svelte';
  import SignIn from '$lib/components/SignIn.svelte';
  import SearchField from '$lib/components/SearchField.svelte';

  const periods = { week: 'This week', month: 'This month', alltime: 'All time' };
  const cache = new Map();
  let period = 'week';
  let search = '';
  let mounted = false;
  let controller;
  let timer;
  let loading = true;
  let failed = false;
  let rows = [];
  let message = '';

  onMount(() => {
    mounted = true;
    return () => { controller?.abort(); clearTimeout(timer); };
  });

  $: if (mounted) schedule(period, search.trim());
  $: scale = rulerScale(Math.max(0, ...rows.map(row => row.total_seconds / 3600)));

  function schedule(period, query) {
    clearTimeout(timer);
    controller?.abort();
    controller = new AbortController();
    const key = period + ':' + query;
    const cached = cache.get(key);
    failed = false;
    if (cached && Date.now() - cached.time < 60000) {
      ({ rows, message } = cached);
      loading = false;
      return;
    }
    loading = true;
    rows = [];
    message = '';
    timer = setTimeout(load, query ? 350 : 0, period, query, key, controller.signal);
  }

  async function ownResult(user, period, signal) {
    // The search also finds longer usernames that contain this one.
    const data = await fetchLeaderboard({ period, search: user.username, limit: 100, signal });
    const me = data.leaderboard.find(row => row.id === user.id);
    return me && { me, context: data.context || [] };
  }

  async function load(period, query, key, signal) {
    const user = $auth.user;
    try {
      const data = await fetchLeaderboard({ period, search: query, limit: 15, signal });
      if (signal.aborted) return;
      const context = data.context || [];
      const result = query && context.length ? context : [...data.leaderboard];
      let hint = '';
      if (user && !query) {
        let me = result.find(row => row.id === user.id);
        let nearby = result;
        if (!me) {
          const extra = await ownResult(user, period, signal).catch(() => null);
          if (extra) {
            me = extra.me;
            nearby = [...extra.context, ...result];
            result.push(me);
          }
        }
        hint = rankMessage(me, nearby.find(row => row.rank === me?.rank - 1));
      }
      if (signal.aborted) return;
      rows = result;
      message = hint;
      cache.set(key, { rows, message, time: Date.now() });
    } catch {
      if (!signal.aborted) failed = true;
    } finally {
      if (!signal.aborted) loading = false;
    }
  }
</script>

<svelte:head><title>Leaderboard | Velocity</title></svelte:head>
<div class="page">
  <header>
    <h1>Who focused most {period === 'alltime' ? 'of all time' : periods[period].toLowerCase()}</h1>
    <div class="row muted" class:guest={!$auth.user} role="status">
      {#if !loading && !search.trim()}
        {#if !$auth.user}Sign in to see where you stand. <SignIn/>
        {:else}{message}{/if}
      {/if}
    </div>
  </header>
  <div class="filters">
    <div class="segments" role="group" aria-label="Period">
      {#each Object.entries(periods) as [id, label]}
        <button aria-pressed={period === id} on:click={() => period = id}>
          {#if id === 'month'}<span class="desktop">This month</span><span class="mobile">Month</span>{:else}{label}{/if}
        </button>
      {/each}
    </div>
    <SearchField label="Search people" bind:value={search}/>
  </div>
  <section class="panel board" aria-label="Leaderboard">
    {#if loading || failed || !rows.length}
      <p role="status">{loading ? 'Loading leaderboard…' : failed ? 'Could not load leaderboard.' : search ? 'No people found.' : 'No sessions yet.'}</p>
    {:else}
      <div class="grid heading">
        <span class="muted desktop">Hours focused</span>
        <div class="ruler" aria-label="Hours focused" role="img">
          {#each scale.ticks as tick, i}
            <span>{#if i === 0}0 h{:else}<span class:optional={i % 2 === 1}>{tick}</span>{/if}</span>
          {/each}
        </div>
      </div>
      <ol>
        {#each rows as row (row.id)}
          {@const own = row.id === $auth.user?.id}
          {@const hours = row.total_seconds / 3600}
          <li class="grid" class:own class:top={row.rank && row.rank <= 3} class:match={row.isMatch}>
            <div class="person">
              <strong>{row.rank ?? '–'}</strong>
              <span class="desktop"><UserAvatar user={row} {own} size="32px"/></span>
              <a href={own ? '/profile' : '/profile/' + encodeURIComponent(row.username)} title={row.username}>
                <span>{row.username}</span>{#if own} (you){/if}
              </a>
            </div>
            <i style:width="{Math.min(100, 100 * hours / scale.max)}%"></i>
            <div class="score muted">
              <strong>{hours.toFixed(1)} h</strong>, {row.sessions} {plural(row.sessions, 'session')}
            </div>
          </li>
        {/each}
      </ol>
    {/if}
  </section>
</div>

<style>
  header div { margin-top: 10px; min-height: 27px; font-size: 18px; }
  header .guest { min-height: 44px; }
  .segments button { padding-inline: 20px; }
  .mobile { display: none; }
  .board { padding: 24px 28px 16px; }
  .grid { display: grid; grid-template-columns: 210px minmax(0, 1fr) 190px; gap: 24px; align-items: center; }
  .heading { padding-bottom: 14px; align-items: end; }
  .ruler {
    display: flex;
    height: 54px;
    border-radius: 10px;
    background: var(--dial);
    color: var(--marks);
    overflow: hidden;
    font-size: 15px;
    font-weight: 600;
    container-type: inline-size;
  }
  .ruler > span {
    flex: 1 1 0;
    padding: 4px 0 0 8px;
    white-space: nowrap;
    min-width: 0;
    background: linear-gradient(var(--marks), var(--marks)) left bottom / 2px 22px no-repeat,
      repeating-linear-gradient(to right, var(--ticks) 0 1.5px, transparent 1.5px 25%) left bottom / 100% 12px no-repeat;
  }
  @container (max-width: 360px) {
    .ruler > span { padding-left: 4px; font-size: 13px; }
  }
  @container (max-width: 305px) {
    .optional { display: none; }
  }
  li { border-top: 1px solid var(--line); min-height: 59px; }
  .person { display: flex; align-items: center; gap: 16px; min-width: 0; }
  .person strong { min-width: 24px; max-width: 40%; font-size: 20px; }
  a { min-width: 44px; flex: 1; display: flex; align-items: center; gap: 4px; min-height: 44px; font-size: 18px; font-weight: 600; color: var(--ink); }
  a span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  a:hover, .match a { text-decoration: underline 3px var(--focus); text-underline-offset: 4px; }
  .top a, .own a { font-weight: 700; }
  i { height: 26px; border-radius: 0 16px 16px 0; background: #74776f; }
  .top i { background: var(--ink); }
  .own i { background: var(--focus); }
  .own .person strong { color: var(--accent-text); }
  .match { background: var(--key); }
  .score { text-align: right; max-width: 100%; }
  .score strong { font-size: 18px; color: var(--ink); }
  @media (min-width: 769px) {
    .filters :global(.search-field) { flex: 0 1 320px; }
  }
  @media (max-width: 900px) {
    .grid { grid-template-columns: minmax(0, 1fr) fit-content(58%); gap: 0 8px; }
    .desktop { display: none; }
    .mobile { display: inline; }
    .board { padding: 18px 18px 10px; }
    .person { gap: 10px; }
    .person strong { font-size: 18px; }
    .score strong { font-size: inherit; }
    i, .ruler { grid-column: 1 / -1; }
    i { grid-row: 2; height: 18px; }
    li { padding-bottom: 10px; }
    .segments button { padding-inline: 8px; }
    header div { font-size: 16px; min-height: 24px; }
  }
  @media (max-width: 370px) {
    .score, a { font-size: 13px; }
    .person { gap: 4px; }
    .person strong { min-width: 16px; }
    header div { min-height: 48px; }
    header .guest { min-height: 78px; }
  }
</style>
