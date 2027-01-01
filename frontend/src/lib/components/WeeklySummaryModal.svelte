<script>
  import { onMount } from 'svelte';
  import ShareCard from './ShareCard.svelte';
  import { auth, fetchLastWeekStats } from '$lib/stores/api';
  import { computeWeeklyStats } from '$lib/utils/weeklyStats';

  const STORAGE_KEY = 'velocity-weekly-summary-seen';

  let show = false;
  let stats = null;
  let username = '';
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
      stats = computeWeeklyStats(data.daily, data.tasksCompleted, data.streak, { isPastWeek: true });
    } catch {
      return;
    }

    if ($auth.user?.id !== user.id) return;
    username = user.username;
    profileImage = user.profile_image || '';

    show = true;
    localStorage.setItem(seenKey, weekKey);
  });
</script>

{#if stats}
  <ShareCard bind:show {username} {profileImage} {stats} period="Last week"/>
{/if}
