<script>
  import { onMount } from 'svelte';
  import { auth, userStats } from '$lib/stores/api';
  import { tasks } from '$lib/stores/tasks';
  import { computeWeeklyStats } from '$lib/utils/weeklyStats';
  import { plural } from '$lib/utils/display';
  import SignIn from '$lib/components/SignIn.svelte';
  import Counter from '$lib/components/Counter.svelte';
  import WeekChart from '$lib/components/WeekChart.svelte';
  import PercentDial from '$lib/components/PercentDial.svelte';

  let loading = true;
  onMount(async () => {
    if ($auth.user) await userStats.refresh();
    loading = false;
  });
  $: hours = Number(($userStats.totalMinutes / 60).toFixed(1));
  $: done = $tasks.filter(task => task.done).length;
  $: week = computeWeeklyStats($userStats.daily);
</script>

<svelte:head><title>Stats | Velocity</title></svelte:head>
<div class="page">
  <h1>Your focus so far</h1>
  {#if !$auth.user}
    <div class="panel row">Sign in to see your focus time, streak and tasks. <SignIn/></div>
  {:else if !$userStats.loaded}
    <p class="panel" role="status">{loading ? 'Loading stats…' : 'Could not load stats.'}</p>
  {:else}
    <div class="panel totals">
      <Counter label="Minutes focused" value={$userStats.totalMinutes} minimum={5}/>
      <Counter label="Sessions" value={$userStats.totalSessions} minimum={3}/>
      <p class="muted">That is <strong>{hours} {plural(hours, 'hour')}</strong> of focus since you joined.</p>
    </div>
    <div class="split">
      <WeekChart days={week.chartDays} streak={$userStats.currentStreak}/>
      <section class="panel progress">
        {#if $tasks.length}
          <PercentDial value={done} total={$tasks.length}/>
          <div>
            <h2>{done} of {$tasks.length} {plural($tasks.length, 'task')} done</h2>
            <p class="muted">{$tasks.length - done} left</p>
          </div>
        {:else}
          <h2>No tasks yet</h2>
          <a class="pill outline" href="/">Go to Timer</a>
        {/if}
      </section>
    </div>
  {/if}
</div>

<style>
  .totals { container-type: inline-size; display: flex; flex-wrap: wrap; align-items: end; gap: 40px 64px; padding: 36px; }
  .totals p { flex: 1 1 200px; font-size: 26px; line-height: 1.3; }
  strong { color: var(--ink); }
  .split { --chart-width: 480px; }
  .progress { --diameter: 210px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; text-align: center; }
  .progress p { margin-top: 4px; }
  @media (max-width: 768px) {
    .totals { --digit: 44px; gap: 22px 28px; padding: 22px; }
    .totals p { font-size: 18px; }
    .progress { flex-direction: row; gap: 20px; text-align: left; }
  }
</style>
