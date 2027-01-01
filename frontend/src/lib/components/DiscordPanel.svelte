<script>
  import { auth } from '$lib/stores/api';
  import { toast } from '$lib/stores/toast';
  import TeamDial from './TeamDial.svelte';
  export let discordId;
  export let own = false;
  let linking = false;
  const statuses = {
    online: ['Online', '#3ba55d'], idle: ['Idle', '#faa81a'],
    dnd: ['Do not disturb', '#ed4245'], offline: ['Offline', '#747f8d']
  };

  async function presence(id) {
    try {
      const res = await fetch('/api/discord/presence/' + id);
      if (res.ok) {
        const data = await res.json();
        if (data.presence) return data.presence;
      }
    } catch {
      // Presence can also be available through Lanyard.
    }
    const res = await fetch('https://api.lanyard.rest/v1/users/' + id);
    if (res.ok) return (await res.json()).data;
  }

  async function connect() {
    linking = true;
    try { await auth.startDiscord({ link: true }); }
    catch (error) { toast.error(error.message); linking = false; }
  }

  function artwork(activity) {
    const key = activity.assets?.large_image;
    if (!key) return '';
    return key.startsWith('mp:external/')
      ? 'https://media.discordapp.net/external/' + key.slice(12)
      : 'https://cdn.discordapp.com/app-assets/' + activity.application_id + '/' + key + '.png';
  }

  $: request = discordId ? presence(discordId).catch(() => null) : null;
</script>

<section class="panel stack">
  {#if !discordId}
    <h2>Discord</h2>
    <p class="muted">Connect Discord to show your status and activities on your public profile.</p>
    <button class="pill solid" disabled={linking} on:click={connect}>Connect Discord</button>
  {:else}
    {#await request}
      <h2>On Discord now</h2>
      <p role="status">Loading activity…</p>
    {:then data}
      {@const status = statuses[data?.discord_status] || statuses.offline}
      {@const spotify = data?.listening_to_spotify && data.spotify}
      {@const activities = (data?.activities || []).filter(a => a.type !== 4 && !(a.type === 2 && spotify))}
      <header class="row">
        <h2>On Discord now</h2>
        {#if data}<span><i style:background={status[1]}></i>{status[0]}</span>{/if}
      </header>
      {#each activities as act}
        {@const image = artwork(act)}
        <div class="activity">
          {#if image}<img src={image} alt=""/>{:else}<span class="tile"><TeamDial/></span>{/if}
          <div>
            <strong>{act.name}</strong>
            {#if act.details}<p>{act.details}</p>{/if}
            {#if act.state}<p>{act.state}</p>{/if}
          </div>
        </div>
      {/each}
      {#if spotify}
        <div class="activity music">
          {#if spotify.album_art_url}<img src={spotify.album_art_url} alt=""/>{/if}
          <div><strong>{spotify.song}</strong><p class="muted">{spotify.artist}{spotify.album ? ' · ' + spotify.album : ''}, on Spotify</p></div>
        </div>
      {:else if !activities.length}
        <p class="muted">{data ? 'No current activity.' : 'Discord activity is unavailable.'}</p>
      {/if}
      {#if own}<p class="muted">Visitors see this on your public profile.</p>{/if}
    {/await}
  {/if}
</section>

<style>
  header { justify-content: space-between; }
  span { display: flex; align-items: center; gap: 8px; }
  i { width: 10px; height: 10px; border-radius: 50%; }
  .activity { display: flex; align-items: center; gap: 16px; padding: 16px; border-radius: 20px; line-height: 1.35; background: var(--band); color: var(--band-ink); }
  img { width: 64px; height: 64px; object-fit: cover; border-radius: 14px; }
  .tile { flex: none; justify-content: center; width: 64px; height: 64px; border-radius: 14px; background: var(--band-line); }
  strong { font-size: 18px; }
  .music { background: var(--recess); color: var(--ink); }
</style>
