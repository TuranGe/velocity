<script>
  import Modal from './Modal.svelte';
  import { audio } from '$lib/stores/audio';
  import { YOUTUBE_TRACKS, extractVideoId } from '$lib/utils/ambientAudio';
  import {
    notificationsEnabled,
    isNotificationSupported,
    getPermission,
    requestNotificationPermission,
    setNotificationsEnabled,
  } from '$lib/utils/notifications';

  export let show = false;
  export let musicPlaying = false;
  export let toggleMusic = () => {};
  export let currentTrack = 'lofi';
  export let onTrackChange = (t) => {};

  const TRACKS = Object.entries(YOUTUBE_TRACKS).map(([id, t]) => ({ id, label: t.label.slice(t.label.indexOf(' ') + 1) }));

  let customUrl = '';
  let customError = '';

  function handleCustomPlay() {
    customError = '';
    const videoId = extractVideoId(customUrl);
    if (!videoId) { customError = 'Please enter a valid YouTube link.'; return; }
    onTrackChange(videoId);
    customUrl = '';
  }

  let notifSupported = isNotificationSupported();
  let notifPermission = notifSupported ? getPermission() : 'unsupported';

  async function handleNotifToggle() {
    if (!notifSupported) return;
    if (notifPermission === 'granted') {
      setNotificationsEnabled(!$notificationsEnabled);
    } else {
      const result = await requestNotificationPermission();
      notifPermission = result;
    }
  }

  function close() { show = false; }
</script>

<Modal {show} label="Sound settings" on:close={close}>
  <button class="round close" aria-label="Close" on:click={close}>
    <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4l12 12M4 16L16 4"/></svg>
  </button>
  <h2>Sound settings</h2>
  <label>Music volume · {Math.round($audio.volume * 100)}%
    <input type="range" min="0" max="1" step="0.01" value={$audio.volume} on:input={e => audio.setVolume(Number(e.target.value))}/>
  </label>
  <div class="tracks" role="group" aria-label="Ambient tracks">
    {#each TRACKS as track}
      <button aria-pressed={currentTrack === track.id} on:click={() => onTrackChange(track.id)}>{track.label}</button>
    {/each}
  </div>
  <form on:submit|preventDefault={handleCustomPlay}>
    <input class="ui-field" aria-label="YouTube link" placeholder="Paste a YouTube link" bind:value={customUrl}/>
    <button>Play</button>
  </form>
  {#if customError}<p role="alert">{customError}</p>{/if}
  <button class="solid" on:click={toggleMusic}>{musicPlaying ? 'Stop music' : 'Play ambient music'}</button>
  {#if !notifSupported}
    <p>Your browser does not support notifications.</p>
  {:else if notifPermission === 'denied'}
    <p>Enable notifications in your browser settings to get alerts.</p>
  {:else}
    <button on:click={handleNotifToggle}>
      Notifications {notifPermission === 'granted' && $notificationsEnabled ? 'on' : 'off'}
    </button>
    <p>Get notified when the timer finishes or a task completes.</p>
  {/if}
</Modal>

<style>
  input { width: 100%; accent-color: var(--accent-text); }
  form, .tracks { display: flex; gap: 8px; }
  .tracks { flex-wrap: wrap; }
  button:not(.solid, .close) { background: var(--key); padding: 0 14px; border-radius: 22px; flex: auto; }
  form input { min-width: 0; }
  form button:not(.solid) { flex: none; }
  button[aria-pressed=true] { box-shadow: inset 0 0 0 2px var(--accent-text); }
  p { color: var(--muted); }
</style>
