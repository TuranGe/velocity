<script>
  import { createEventDispatcher } from 'svelte';
  export let show = false;
  export let wide = false;
  export let label = 'Dialog';
  const dispatch = createEventDispatcher();

  function open(node) {
    const outside = event => {
      if (event.target === node) dispatch('close');
    };
    node.showModal();
    node.addEventListener('click', outside);
    return {
      destroy() {
        node.removeEventListener('click', outside);
        node.close();
      }
    };
  }
</script>

{#if show}
  <dialog use:open class:wide aria-label={label} on:cancel|preventDefault={() => dispatch('close')}>
    <div class="box">
      <slot />
    </div>
  </dialog>
{/if}

<style>
  :global(body:has(dialog[open])) { overflow: hidden; }
  dialog {
    width: min(420px, 100% - 24px);
    max-height: calc(100dvh - 32px);
    margin: auto;
    border: 0;
    border-radius: 24px;
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-lg);
    overscroll-behavior: contain;
  }
  dialog.wide { width: min(680px, 100% - 24px); }
  dialog::backdrop { background: rgb(10 12 9 / 65%); }
  .box {
    position: relative;
    padding: clamp(18px, 5vw, 32px);
    display: flex;
    flex-direction: column;
    gap: 18px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .box :global(.close) {
    position: absolute;
    right: 10px;
    top: 10px;
    background: var(--key);
  }
  .box :global(h2) { padding-right: 40px; font-size: 22px; }
</style>
