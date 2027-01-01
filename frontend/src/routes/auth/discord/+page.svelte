<script>
  import { onMount } from 'svelte';
  import { auth } from '$lib/stores/api';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { toast } from '$lib/stores/toast';
  import TeamDial from '$lib/components/TeamDial.svelte';
  let error = '';

  onMount(async () => {
    try {
      const code = $page.url.searchParams.get('code');
      const state = $page.url.searchParams.get('state');

      if (!code || !state) {
        error = "No authorization code received";
        return;
      }

      const { purpose, user } = await auth.completeDiscord(code, state);

      if (purpose === 'link') {
        toast.success("Discord account linked!");
        goto('/profile');
      } else {
        toast.success(`Welcome, ${user.username}!`);
        goto('/');
      }
    } catch (e) {
      error = e.message || "Discord authentication failed";
    }
  });
</script>

<svelte:head><title>Connect Discord | Velocity</title></svelte:head>
<div class="page">
  <section class="panel stack">
    {#if error}
      <h1>Discord connection failed</h1>
      <p role="alert">{error}</p>
      <a class="pill solid" href="/">Back to the timer</a>
    {:else}
      <div class="spinner"><TeamDial/></div>
      <h1>Connecting to Discord</h1>
    {/if}
  </section>
</div>

<style>
  .page { min-height: calc(100dvh - 90px - var(--bottom-space)); align-items: center; justify-content: center; text-align: center; }
  section { align-items: center; max-width: 100%; }
  .spinner { display: flex; animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
