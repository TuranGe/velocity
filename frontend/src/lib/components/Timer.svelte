<script>
  import { onMount, tick } from 'svelte';
  import { timer } from '$lib/stores/timer';
  import TimerDial from './TimerDial.svelte';
  import Modal from './Modal.svelte';

  const modes = [
    { id: 'focus', name: 'Focus', key: 'f' },
    { id: 'short-break', name: 'Short', key: 's' },
    { id: 'long-break', name: 'Long', key: 'l' },
    { id: 'custom', name: 'Custom', key: 'c' }
  ];
  let custom = false;
  let minutes = 45;
  let input;
  let now = 0;
  $: running = $timer.status === 'running';
  $: mode = modes.find(item => item.id === $timer.mode);
  $: resting = mode.id.endsWith('-break');
  $: label = resting ? mode.name + ' break' : mode.name;
  $: end = now ? new Date(now + $timer.remaining * 1000).toTimeString().slice(0, 5) : '--:--';

  function refresh() {
    now = Date.now();
  }

  onMount(() => {
    let clock;
    const stop = timer.subscribe(state => {
      refresh();
      clearTimeout(clock);
      if (state.status !== 'running') scheduleRefresh(state.remaining);
    });

    function scheduleRefresh(remaining) {
      const untilNextMinute = 60000 - (Date.now() + remaining * 1000) % 60000;
      clock = setTimeout(() => {
        refresh();
        scheduleRefresh(remaining);
      }, untilNextMinute);
    }

    return () => {
      stop();
      clearTimeout(clock);
    };
  });

  async function choose(id) {
    if (running) return;
    if (id === 'custom') {
      custom = true;
      await tick();
      input?.select();
    } else timer.setMode(id);
  }

  function applyDuration() {
    if (running || !Number.isInteger(minutes) || minutes < 1 || minutes > 180) return;
    timer.setDuration('custom', minutes);
    timer.setMode('custom');
    custom = false;
  }

  function toggle() {
    if (running) return timer.pause();
    if ($timer.status === 'completed') timer.reset();
    timer.start();
  }

  function skip() {
    const cycle = ['focus', 'short-break', 'long-break'];
    timer.setMode(cycle[(cycle.indexOf(mode.id) + 1) % cycle.length]);
  }

  function shortcuts(event) {
    if (!(event.target instanceof Element) || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
    if (event.target.closest('input, textarea, select, [contenteditable], dialog') || document.querySelector('dialog[open]')) return;
    if (event.code === 'Space') {
      if (event.target.closest('button, a') && !event.target.closest('.modes, .actions')) return;
      event.preventDefault();
      toggle();
    }
    const key = event.key.toLowerCase();
    if (key === 'r') timer.reset();
    const target = modes.find(item => item.key === key);
    if (target) choose(target.id);
  }
</script>

<svelte:window on:keydown={shortcuts} on:focus={refresh}/>
<svelte:document on:visibilitychange={refresh}/>

<section aria-label="Timer" class:resting>
  <div class="modes" role="group" aria-label="Timer mode">
    {#each modes as item}
      <button disabled={running} aria-pressed={item.id === mode.id} on:click={() => choose(item.id)}>{item.name}</button>
    {/each}
  </div>
  <TimerDial {label}/>
  <div class="base">
    <div class="session">
      <span><span class="prefix">Session </span>{$timer.session} of 4</span>
      <span class="dots" aria-hidden="true">
        {#each [1, 2, 3, 4] as n}
          <i class:past={n < $timer.session} class:current={n === $timer.session}></i>
        {/each}
      </span>
    </div>
    <div class="actions">
      <button aria-label="Reset" on:click={timer.reset}>
        <svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5"/></svg>
      </button>
      <button class="primary" aria-label={running ? 'Pause' : 'Start'} on:click={toggle}>
        <svg width="30" height="30" viewBox="0 0 24 24">
          {#if running}<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="4"/>
          {:else}<path d="M7 5l11 7-11 7z" fill="currentColor"/>{/if}
        </svg>
      </button>
      <button aria-label="Skip" on:click={skip}>
        <svg width="22" height="22" viewBox="0 0 24 24"><path d="M6 5l9 7-9 7zM18.5 5v14"/></svg>
      </button>
    </div>
    <div class="end">{resting ? 'Back at' : 'Ends at'} <strong>{end}</strong></div>
  </div>
</section>

<Modal show={custom} label="Custom duration" on:close={() => custom = false}>
  <h2>Custom duration</h2>
  <form on:submit|preventDefault={applyDuration}>
    <label>Minutes (1–180)
      <input class="ui-field" type="number" min="1" max="180" required bind:value={minutes} bind:this={input}/>
    </label>
    <button type="button" on:click={() => custom = false}>Cancel</button>
    <button class="solid">Apply</button>
  </form>
</Modal>

<style>
  section {
    --mode: var(--focus);
    --shade: rgb(27 28 26 / 50%);
    --shine: #ffffff80;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 26px;
    padding: 30px;
    width: 100%;
    border-radius: 44px;
    background: var(--panel);
    box-shadow: inset 0 2px var(--light-edge), inset 0 -3px var(--shadow-edge), 0 28px 44px -26px var(--shade);
  }
  :global([data-theme=dark]) section { --shade: #000c; --shine: #ffffff25; }
  .resting { --mode: var(--break); }
  .modes {
    display: flex;
    width: 100%;
    gap: 4px;
    padding: 5px;
    border-radius: 30px;
    background: var(--recess);
    box-shadow: inset 0 2px 4px #0004;
  }
  .modes button { flex: 1 1 auto; padding: 0 14px; border-radius: 24px; font-weight: 600; }
  .modes button[aria-pressed=true] { background: var(--key-active); box-shadow: 0 2px 5px #0006; }
  .base { display: grid; width: 100%; align-items: center; grid-template-columns: 1fr auto 1fr; gap: 16px; }
  .session { display: flex; flex-direction: column; gap: 6px; font-weight: 600; }
  .dots { display: flex; gap: 10px; }
  i { width: 14px; height: 14px; border-radius: 50%; background: var(--recess); box-shadow: inset 0 1px 2px #0007; }
  .past { background: var(--ink); }
  .current { background: var(--mode); }
  .actions { display: flex; gap: 18px; align-items: center; justify-content: center; }
  .actions button {
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    border-radius: 50%;
    background: var(--key);
    box-shadow: inset 0 1px var(--shine), inset 0 -3px rgb(0 0 0 / 22%), 0 6px 12px -4px var(--shade);
  }
  .actions button:active { transform: translateY(2px); }
  .actions .primary { width: 88px; height: 88px; color: var(--on-accent); background: var(--mode); }
  svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linejoin: round; stroke-linecap: round; }
  .end { color: var(--muted); text-align: right; }
  strong { display: block; color: var(--ink); }
  form { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  label { grid-column: 1 / -1; }
  @media (max-width: 600px), (min-width: 961px) and (max-width: 1199px) {
    section { padding: 16px 16px 20px; border-radius: 32px; gap: 14px; }
    .modes button { padding: 0 8px; }
    .base { grid-template-columns: auto auto; gap: 14px 0; }
    .actions { grid-area: 1 / 1 / 2 / 3; }
    .session { flex-direction: row-reverse; justify-content: flex-end; gap: 12px; align-items: center; }
    .prefix { display: none; }
    strong { display: inline; }
  }
  @media (max-width: 359px) {
    .modes button { padding: 0 2px; }
    .base, .modes { font-size: 14px; }
    .dots { gap: 6px; }
  }
</style>
