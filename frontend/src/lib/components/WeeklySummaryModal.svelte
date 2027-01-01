<script>
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import Modal from './Modal.svelte';
  import RecapCard from './RecapCard.svelte';
  import { auth, fetchLastWeekStats } from '$lib/stores/api';
  import { computeWeeklyStats } from '$lib/utils/weeklyStats';

  const STORAGE_KEY = 'velocity-weekly-summary-seen';

  let show = false;
  let stats = null;
  let username = '';
  let initials = '?';
  let profileImage = '';

  function isoWeekKey(d) {
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() - dayNum + 3);
    const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
    const weekNum = 1 + Math.round(((date - firstThursday) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
    return `${date.getUTCFullYear()}-W${weekNum}`;
  }

  onMount(async () => {
    if (!browser) return;
    const user = $auth.user;
    if (!user) return;

    const now = new Date();

    if (now.getDay() !== 1) return;

    const weekKey = isoWeekKey(now);
    const seenKey = `${STORAGE_KEY}:${user.id}`;
    if (localStorage.getItem(seenKey) === weekKey) return;

    try {
      const data = await fetchLastWeekStats();

      if (!data.stats || data.stats.total_sessions === 0) {
        localStorage.setItem(seenKey, weekKey);
        return;
      }
      stats = computeWeeklyStats(data.daily, data.tasksCompleted, data.streak, { isPastWeek: true, locale: 'en-US' });
    } catch {
      return;
    }

    username = user.username;
    initials = user.username?.slice(0, 1).toUpperCase() ?? '?';
    profileImage = user.profile_image || '';

    show = true;
    localStorage.setItem(seenKey, weekKey);
  });

  function close() {
    show = false;
  }
</script>

{#if stats}
<Modal bind:show wide label="Weekly recap" on:close={close}>
  <button class="round close" aria-label="Close" on:click={close}>
    <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4l12 12M4 16L16 4"/></svg>
  </button>
  <h2>Last week in focus</h2>
  <RecapCard
    {username}
    {initials}
    {profileImage}
    totalHours={stats.totalHours}
    totalSessions={stats.totalSessions}
    doneTasks={stats.tasksCompleted}
    chartDays={stats.chartDays}
    currentStreak={stats.currentStreak}
    periodLabel="Last week"
    filenameSuffix="weekly-recap"
  />
</Modal>
{/if}
