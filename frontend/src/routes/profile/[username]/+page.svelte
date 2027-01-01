<script>
  import { page } from '$app/stores';
  import { onDestroy } from 'svelte';
  import ProfileHeader from '$lib/components/ProfileHeader.svelte';
  import RecentSessions from '$lib/components/RecentSessions.svelte';
  import DiscordPanel from '$lib/components/DiscordPanel.svelte';
  import TeamDial from '$lib/components/TeamDial.svelte';

  let controller;
  async function loadProfile(username) {
    controller?.abort();
    controller = new AbortController();
    const res = await fetch('/api/users/' + encodeURIComponent(username) + '/profile', { signal: controller.signal });
    if (!res.ok) throw new Error(res.status === 404 ? 'User not found.' : 'Could not load profile.');
    return res.json();
  }
  onDestroy(() => controller?.abort());
  $: username = $page.params.username;
  $: request = loadProfile(username);
</script>

<svelte:head><title>{username} | Velocity</title></svelte:head>
<div class="page">
  {#await request}
    <p class="panel" role="status">Loading profile…</p>
  {:then profile}
    <ProfileHeader user={profile.user} stats={profile.stats} teamCount={profile.teams.length}/>
    <div class="split">
      <RecentSessions sessions={profile.recentSessions}/>
      <section class="panel stack">
        <h2>Teams</h2>
        {#each profile.teams as team}
          <div class="row">
            <TeamDial color={team.color}/>
            <div><strong>{team.name}</strong><p class="muted">{team.category}</p></div>
          </div>
        {:else}
          <p class="muted">No teams yet.</p>
        {/each}
      </section>
    </div>
    {#if profile.user.discord_id}<DiscordPanel discordId={profile.user.discord_id}/>{/if}
  {:catch error}
    <div class="panel row" role="alert">
      {error.message === 'User not found.' ? error.message : 'Could not load profile.'}
      <a class="pill outline" href="/leaderboard">Back to leaderboard</a>
    </div>
  {/await}
</div>

<style>
  .row p { text-transform: capitalize; }
</style>
