<script>
  export let color = 'var(--focus)';
</script>

<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="20" cy="20" r="19" fill="var(--dial)"/>
  <path d="M20 20V5A15 15 0 0 1 34.27 24.64Z" fill={color}/>
  <circle cx="20" cy="20" r="4" fill="var(--marks)"/>
</svg>

<style>
  svg { flex: none; }
</style>
