<script>
  import UserAvatar from './UserAvatar.svelte';
  import { plural } from '$lib/utils/display';
  export let user;
  export let stats;
  export let teamCount;
  export let streak = null;
  export let editPhoto = null;
  $: count = stats?.total_sessions;
</script>

<header class="panel">
  {#if editPhoto}
    <button class="photo" aria-label="Edit photo" on:click={editPhoto}>
      <UserAvatar {user} own size="var(--avatar)"/>
    </button>
  {:else}
    <div class="photo"><UserAvatar {user} size="var(--avatar)"/></div>
  {/if}
  <div class="person">
    <h1>{user.username}</h1>
    {#if user.bio}<p class="muted">{user.bio}</p>{/if}
    {#if user.discord_id}<div class="connected">Discord connected</div>{/if}
  </div>
  <slot/>
</header>
<div class="numbers">
  <div><strong>{count ?? '–'}</strong>{plural(count,'session')}</div>
  <div><strong>{stats ? (stats.total_seconds / 3600).toFixed(1) + ' h' : '–'}</strong>focused</div>
  {#if streak !== null}<div><strong>{streak} {plural(streak,'day')}</strong>streak</div>{/if}
  <div><strong>{teamCount ?? '–'}</strong>{plural(teamCount,'team')}</div>
</div>

<style>
  header { --avatar: 136px; display: flex; align-items: center; gap: 32px; flex-wrap: wrap; }
  .photo { border-radius: 50%; box-shadow: 0 0 0 8px var(--field), 0 0 0 11px var(--rim); }
  .person { flex: 1 1 320px; min-width: 0; display: grid; gap: 6px; }
  p { font-size: 18px; white-space: pre-line; }
  .connected { display: flex; gap: 8px; align-items: center; font-weight: 600; }
  .connected::before { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--break); }
  .numbers { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 18px 24px; padding: 0 32px; color: var(--muted); }
  strong { display: block; font-size: 40px; line-height: 1.1; color: var(--ink); letter-spacing: -.5px; }
  @media (max-width: 768px) {
    header { --avatar: 88px; gap: 20px; }
    .photo { box-shadow: 0 0 0 6px var(--field), 0 0 0 8px var(--rim); }
    .person { flex-basis: 130px; }
    p { font-size: 16px; }
    .numbers { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: row; padding-inline: 4px; }
    strong { font-size: 28px; }
  }
</style>
