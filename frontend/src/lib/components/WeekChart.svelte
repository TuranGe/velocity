<script>
  export let days;
  export let streak = null;
  $: max = Math.max(1, ...days.map(day => day.minutes));
</script>

<section class="panel chart">
  <header>
    <h2>Last 7 days, in minutes</h2>
    {#if streak !== null}<span class="muted">{streak} day streak</span>{/if}
  </header>
  <div class="bars">
    {#each days as day}
      <div class:today={day.isToday} class:empty={!day.minutes}>
        <strong>{day.minutes}</strong>
        <i style:height="{day.minutes / max * 100}%"></i>
        <span>{day.isToday ? 'Today' : day.label}</span>
      </div>
    {/each}
  </div>
</section>

<style>
  .chart { flex: 2 1 var(--chart-width, 440px); container-type: inline-size; }
  header { display: flex; justify-content: space-between; gap: 4px 16px; align-items: baseline; flex-wrap: wrap; }
  .bars { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px; margin: 54px 0 32px; }
  .bars div { height: 170px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 8px; position: relative; }
  strong { font-weight: 600; font-size: clamp(13px, 5cqw, 16px); }
  i { width: min(100%, 64px); background: var(--ink); border-radius: 8px 8px 3px 3px; min-height: 4px; flex: none; }
  .empty i { background: var(--rim); }
  .today:not(.empty) i { background: var(--focus); }
  .bars span { white-space: nowrap; position: absolute; top: calc(100% + 8px); color: var(--muted); }
  .today span { color: var(--ink); font-weight: 700; }
  @media (max-width: 768px) {
    .chart { flex-basis: 300px; }
    .bars div { height: 104px; }
  }
  @container (max-width: 310px) {
    .bars { gap: 4px; font-size: 13px; }
  }
</style>
