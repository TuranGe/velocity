<script>
  import { onMount } from 'svelte';
  import { auth } from '$lib/stores/api';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { toast } from '$lib/stores/toast';
  import { inviteLink, takeInvite } from '$lib/utils/invite';
  import StatusPage from '$lib/components/StatusPage.svelte';
  let error = '';
  let invite = '';

  onMount(async () => {
    try {
      const code = $page.url.searchParams.get('code');
      const state = $page.url.searchParams.get('state');
      invite = takeInvite(localStorage, state);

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
        goto(invite ? inviteLink('', invite) : '/');
      }
    } catch (e) {
      error = e.message || "Discord authentication failed";
    }
  });
</script>

<svelte:head><title>Connect Discord | Velocity</title></svelte:head>
<StatusPage title={error ? 'Discord connection failed' : 'Connecting to Discord'} busy={!error}>
  {#if error}
    <p role="alert">{error}</p>
    {#if invite}
      <a class="pill solid" href={inviteLink('', invite)}>Back to the invite</a>
    {:else}
      <a class="pill solid" href="/">Back to the timer</a>
    {/if}
  {/if}
</StatusPage>
