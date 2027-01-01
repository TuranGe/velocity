<script>
  import NavAuthModal from './NavAuthModal.svelte';
  let show = false;
</script>

<button class="pill solid" on:click={() => show = true}>Sign in</button>
<NavAuthModal bind:show/>
