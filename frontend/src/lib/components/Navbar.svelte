<script>
  import { tick, onDestroy } from 'svelte';
  import { page } from '$app/stores';
  import ThemeToggle from './ThemeToggle.svelte';
  import SoundSettings from './SoundSettings.svelte';
  import NavAuthModal from './NavAuthModal.svelte';
  import { createAmbientEngine } from '$lib/utils/ambientAudio';
  import { auth } from '$lib/stores/api';
  import { audio } from '$lib/stores/audio';
  import { toast } from '$lib/stores/toast';
  import { timer } from '$lib/stores/timer';

  export let toggleTheme;
  let profile, mobileButton, trigger;

  let musicPlaying = false;
  let currentTrack = 'lofi';
  const ambient = createAmbientEngine();

  let showSoundSettings = false;
  let showAuthModal = false;
  let showProfile = false;

  $: user = $auth.user;
  const home = { href: '/', label: 'Timer', icon: 'M4 13a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 9v4l3 2M9.5 2.5h5' };
  const teams = {
    href: '/teams', label: 'Teams',
    icon: 'M5.5 9a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M3 20a6 6 0 0 1 12 0M16 6a3.5 3.5 0 0 1 0 6.5M17.5 15a6 6 0 0 1 3.5 5'
  };
  const ranks = { href: '/leaderboard', label: 'Leaderboard', icon: 'M7 4h10v6a5 5 0 0 1-10 0zM12 15v5M8 20h8' };
  const stats = { href: '/stats', label: 'Stats', icon: 'M5 20v-7M12 20V5M19 20v-10' };
  const links = [home, teams, ranks, stats];
  const tabs = [home, stats, { ...ranks, label: 'Ranks' }, teams];

  $: if (musicPlaying) ambient.setVolume($audio.volume);
  onDestroy(() => ambient.stop({ immediate: true }));

  function toggleMusic() {
    if (musicPlaying) {
      musicPlaying = false;
      ambient.stop();
    } else {
      audio.setEnabled(true);
      handleTrackChange(currentTrack);
    }
  }

  function handleTrackChange(trackIdOrVideoId) {
    currentTrack = trackIdOrVideoId;
    if (musicPlaying) ambient.changeTrack(currentTrack, $audio.volume);
    else {
      musicPlaying = true;
      ambient.start(currentTrack, $audio.volume);
    }
  }

  let lastTimerMode = '';
  const MODE_TRACKS = { 'focus': 'lofi', 'short-break': 'nature', 'long-break': 'nature', 'custom': 'lofi' };
  $: if ($timer.mode !== lastTimerMode) {
    lastTimerMode = $timer.mode;
    const targetTrack = MODE_TRACKS[$timer.mode] || 'lofi';
    if (musicPlaying && currentTrack !== targetTrack) handleTrackChange(targetTrack);
  }

  function handleLogout() {
    auth.logout();
    showProfile = false;
    toast.info("Logged out");
  }

  function dismiss(event) {
    if (showProfile && !profile?.contains(event.target) && !mobileButton?.contains(event.target)) {
      showProfile = false;
    }
  }

  function openProfile(event) {
    if (!user) {
      showAuthModal = true;
      return;
    }
    trigger = event.currentTarget;
    showProfile = !showProfile;
    if (showProfile) tick().then(() => profile?.querySelector('a')?.focus());
  }

  function closeProfile(event) {
    if (event.key === 'Escape' && showProfile) {
      showProfile = false;
      trigger.focus();
    }
  }
</script>

<svelte:window on:pointerdown={dismiss} on:focusin={dismiss} on:keydown={closeProfile} />

<header>
  <a class="brand" href="/">
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <circle cx="13" cy="13" r="12" fill="currentColor"/>
      <path d="M13 13V1a12 12 0 0 1 11.4 15.7z" fill="var(--focus)"/>
    </svg>
    Velocity
  </a>
  <nav aria-label="Main">
    {#each links as link}
      <a href={link.href} aria-current={$page.url.pathname === link.href ? 'page' : undefined}>{link.label}</a>
    {/each}
  </nav>
  <div class="controls">
    <button class="round" class:playing={musicPlaying} aria-label="Sound settings" on:click={() => showSoundSettings = true}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
        <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>
      </svg>
    </button>
    <ThemeToggle toggle={toggleTheme}/>
    <div class="account" bind:this={profile}>
      <button class="solid" aria-expanded={showProfile} on:click={openProfile}>{user?.username || 'Sign in'}</button>
      {#if showProfile && user}
        <div class="menu">
          <a href="/profile" on:click={() => showProfile = false}>Profile</a>
          <a href="/stats" on:click={() => showProfile = false}>Stats</a>
          <button on:click={handleLogout}>Sign out</button>
        </div>
      {/if}
    </div>
  </div>
</header>

<nav class="tabs" aria-label="Mobile navigation">
  {#each tabs as link}
    <a href={link.href} aria-current={$page.url.pathname === link.href ? 'page' : undefined}>
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d={link.icon}/>
      </svg>
      {link.label}
    </a>
  {/each}
  <button bind:this={mobileButton} aria-expanded={showProfile} aria-current={$page.url.pathname.startsWith('/profile') ? 'page' : undefined} on:click={openProfile}>
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
      <circle cx="12" cy="8.5" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>
    </svg>
    Profile
  </button>
</nav>

<SoundSettings bind:show={showSoundSettings} {musicPlaying} {toggleMusic} {currentTrack} onTrackChange={handleTrackChange}/>
<NavAuthModal bind:show={showAuthModal}/>

<style>
  header, nav, a, .controls { display: flex; align-items: center; }
  header { padding: 20px var(--gutter); gap: clamp(16px, 2.5vw, 36px); line-height: 1.5; font-weight: 500; }
  .brand, .controls { gap: 10px; }
  .brand { font-size: 20px; font-weight: 700; }
  nav { gap: clamp(14px, 2vw, 28px); }
  a { min-height: 44px; min-width: 44px; color: inherit; }
  a:hover, .menu button:hover { color: var(--accent-hover); }
  header nav [aria-current] { font-weight: 700; text-decoration: underline 3px var(--focus); text-underline-offset: 8px; }
  .controls { margin-left: auto; }
  .playing { box-shadow: inset 0 0 0 2px var(--focus); }
  .account { position: relative; }
  .solid { max-width: min(18vw, 240px); text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
  .menu {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    background: var(--panel);
    border-radius: 18px;
    box-shadow: var(--shadow-md);
    padding: 10px 20px;
    min-width: 160px;
    z-index: 210;
  }
  .tabs { display: none; }
  @media (max-width: 768px) {
    header { padding: 12px 20px 6px; }
    header nav, .solid { display: none; }
    .account { display: contents; }
    .menu { position: fixed; top: auto; bottom: calc(var(--bottom-space) + 6px); right: 10px; }
    .tabs {
      display: flex;
      position: fixed;
      inset: auto 0 0;
      padding: 6px 8px calc(14px + env(safe-area-inset-bottom));
      gap: 0;
      border-top: 1px solid var(--line);
      background: var(--panel);
      z-index: 200;
      color: var(--muted);
      font: 600 13px/1.5 var(--font-ui);
    }
    .tabs > * {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      min-height: 52px;
      gap: 3px;
    }
    .tabs [aria-current], .tabs [aria-expanded=true] { color: var(--ink); font-weight: 700; }
    .tabs [aria-current] svg { color: var(--focus); }
  }
</style>
