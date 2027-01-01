<script>
  import Modal from './Modal.svelte';
  export let show = false;
  const commands = [
    ['Space', 'Start or pause'], ['R', 'Reset'], ['F', 'Focus'], ['S', 'Short break'],
    ['L', 'Long break'], ['C', 'Custom duration'], ['?', 'Toggle this guide'], ['Esc', 'Close']
  ];
  function close() { show = false; }
</script>

<Modal {show} label="Keyboard shortcuts" on:close={close}>
  <button class="round close" aria-label="Close" on:click={close}>
    <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4l12 12M4 16L16 4"/></svg>
  </button>
  <h2>Keyboard shortcuts</h2>
  {#each commands as [key, description]}
    <div>{description}<kbd>{key}</kbd></div>
  {/each}
</Modal>

<style>
  div { display: flex; justify-content: space-between; align-items: center; }
  kbd { background: var(--key); padding: 4px 12px; border-radius: 8px; font: inherit; font-weight: 700; }
</style>
