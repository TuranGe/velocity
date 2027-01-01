<script>
  import { timer, timeDisplay } from '$lib/stores/timer';

  export let label;
  let width = 500;
  const marks = Array.from({ length: 12 }, (_, i) => {
    const angle = i * Math.PI / 6;
    return { x: Math.round(206 * Math.sin(angle)), y: 9 - Math.round(206 * Math.cos(angle)) };
  });

  $: duration = $timer.remaining + $timer.elapsed;
  $: scale = duration <= 3600 ? 60 : duration <= 7200 ? 120 : 180;
  $: angle = 2 * Math.PI * $timer.remaining / (scale * 60);
  $: x = 172 * Math.sin(angle);
  $: y = -172 * Math.cos(angle);
  $: minimum = Math.ceil(13 * 560 / (width || 500));
</script>

<div bind:clientWidth={width} class:complete={$timer.status === 'completed'}>
  <svg role="img" aria-label="{label}, {$timeDisplay} remaining" viewBox="-280 -280 560 560" text-anchor="middle">
    <circle r="276" fill="var(--rim)"/>
    <circle r="270" fill="var(--bezel)"/>
    <circle r="262" fill="var(--dial)"/>
    {#each Array(60) as _, i}
      <path d="M0 -250v12" stroke="var(--ticks)" stroke-width="2" transform="rotate({i * 6})"/>
    {/each}
    <g fill="var(--marks)" font-size={Math.max(26, minimum)} font-weight="600">
      {#each marks as mark, i}
        <path d="M0 -250v20" stroke="var(--marks)" stroke-width="4" transform="rotate({i * 30})"/>
        <text x={mark.x} y={mark.y}>{i * scale / 12}</text>
      {/each}
    </g>
    {#if $timer.remaining === scale * 60}
      <circle r="172" fill="var(--mode)"/>
    {:else if $timer.remaining > 0}
      <path d="M0 0L0 -172A172 172 0 {angle > Math.PI ? 1 : 0} 1 {x} {y}Z" fill="var(--mode)"/>
    {/if}
    {#if $timer.remaining > 0}
      <path d="M0 0L{x} {y}" stroke="white" stroke-width="5" stroke-linecap="round"/>
    {/if}
    <circle r="96" fill="var(--rim)"/>
    <circle r="92" fill="var(--hub)"/>
    <text y={width < 410 ? 14 : 18} fill="var(--ink)" font-weight="700"
      font-size={$timeDisplay.length > 5 ? 51 : 62} letter-spacing="-2">{$timeDisplay}</text>
    <text y={width < 410 ? 50 : 46} fill="var(--muted)" font-size={Math.max(18, minimum)}>{label}</text>
  </svg>
</div>

<style>
  div { width: min(100%, 500px); }
  svg { display: block; width: 100%; }
  .complete { animation: finish 750ms ease-out; }
  @keyframes finish {
    35% { transform: scale(1.055); filter: drop-shadow(0 0 10px var(--mode)); }
  }
  @media (max-width: 600px) {
    div { width: min(100%, 294px); }
  }
</style>
