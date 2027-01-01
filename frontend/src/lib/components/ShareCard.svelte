<script>
  import { browser } from '$app/environment';
  import Modal from './Modal.svelte';
  import RecapCard from './RecapCard.svelte';
  export let show = false;
  export let username;
  export let profileImage;
  export let stats;
  export let period = 'Last 7 days';

  let card;
  let busy = false;
  let error = '';
  const canShare = browser && navigator.share && navigator.canShare?.({
    files: [new File(['png'], 'velocity.png', { type: 'image/png' })]
  });

  function close() {
    show = false;
    error = '';
  }

  async function handleNativeShare() {
    busy = true;
    error = '';
    try {
      const file = await card.png();
      await navigator.share({ files: [file], title: 'Velocity' });
    } catch (e) {
      if (e.name !== 'AbortError') error = 'Could not share this image.';
    } finally {
      busy = false;
    }
  }

  async function download() {
    busy = true;
    error = '';
    try {
      const file = await card.png();
      const link = document.createElement('a');
      link.download = file.name;
      link.href = URL.createObjectURL(file);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    } catch {
      error = 'Could not download this image.';
    } finally {
      busy = false;
    }
  }
</script>

<Modal {show} wide label="Weekly recap" on:close={close}>
  <button class="round close" aria-label="Close" on:click={close}>
    <svg width="20" height="20" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4l12 12M4 16L16 4"/></svg>
  </button>
  <h2>{period === 'Last week' ? 'Last week in focus' : 'Share your week'}</h2>
  <RecapCard bind:this={card} {username} {profileImage} {stats} {period}/>
  {#if error}<p role="alert">{error}</p>{/if}
  <div class="row">
    <button class="pill solid" disabled={busy} on:click={download}>Download</button>
    {#if canShare}
      <button class="pill orange" disabled={busy} on:click={handleNativeShare}>Share</button>
    {/if}
  </div>
</Modal>
