<script>
  export let value;
  export let total;
  $: percent = total ? Math.min(100, Math.round(100 * value / total)) : 0;
</script>

<svg viewBox="-100 -100 200 200" role="img" aria-label="{percent}%">
  <circle r="99" fill="var(--rim)"/>
  <circle r="95" fill="var(--dial)"/>
  {#each Array(10) as _, i}
    <path d="M0 -88v9" transform="rotate({i * 36})" stroke="var(--marks)" stroke-width="2"/>
  {/each}
  <circle r="51" pathLength="100" stroke-dasharray={percent < 100 ? `${percent} 100` : null} fill="none"
    transform="rotate(-90)" stroke="var(--focus)" stroke-width="40"/>
  {#if percent > 0 && percent < 100}
    <path d="M0 -72v40" transform="rotate({percent * 3.6})" stroke="white" stroke-width="3"/>
  {/if}
  <circle r="38" fill="var(--hub)" stroke="var(--rim)" stroke-width="2"/>
  <text y="8" text-anchor="middle" font-size="23" font-weight="700" fill="var(--ink)">{percent}%</text>
</svg>

<style>
  svg { flex: none; width: var(--diameter, 200px); max-width: 100%; }
  @media (max-width: 768px) {
    svg { width: clamp(114px, 33vw, 130px); }
  }
</style>
