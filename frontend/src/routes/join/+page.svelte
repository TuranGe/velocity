<script context="module">
  // The invite that was last open here, and who had it open. It outlives the page, which
  // is rebuilt when the account changes.
  let last = {};
</script>

<script>
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { auth, joinTeamByCode } from '$lib/stores/api';
  import { toast } from '$lib/stores/toast';
  import { openInvite } from '$lib/utils/invite';
  import SignIn from '$lib/components/SignIn.svelte';
  import StatusPage from '$lib/components/StatusPage.svelte';

  const BROKEN = "This invite link doesn't work anymore. Ask the team for a new one.";
  const titles = {
    opening: 'Opening the invite',
    invited: "You're invited to a team",
    joining: 'Joining the team',
    failed: 'Could not join the team'
  };
  let step = 'opening';
  let code = '';
  let error = '';
  let attempt = 0; // an answer only counts while its attempt is the latest one

  onMount(() => {
    open();
    return () => { attempt++; };
  });

  function open() {
    attempt++;
    code = openInvite(location);
    const user = $auth.user?.id;
    // Somebody signed in elsewhere while the invite was open here, so they are asked first.
    const ask = last.code === code && last.user !== user && !auth.signedInHere();
    last = { code, user };
    if (!code) fail(BROKEN);
    else if (!user || ask) step = 'invited';
    else join();
  }

  function fail(message) {
    error = message;
    step = 'failed';
  }

  async function join() {
    const current = ++attempt;
    step = 'joining';
    let failure;
    try {
      const { team } = await joinTeamByCode(code);
      if (current === attempt) toast.success(`Joined "${team.name}"!`);
    } catch (e) {
      failure = e;
    }
    if (current !== attempt) return;
    if (failure?.code === 'ERR_409') toast.info("You're already in this team.");
    else if (failure) {
      return fail({ ERR_404: BROKEN, ERR_403: failure.message }[failure.code]
        ?? 'Something went wrong. Check your connection and try again.');
    }
    goto('/teams', { replaceState: true });
  }
</script>

<svelte:window on:hashchange={open}/>
<svelte:head><title>Join a team | Velocity</title></svelte:head>
<StatusPage title={titles[step]} busy={step === 'opening' || step === 'joining'}>
  {#if step === 'invited'}
    {#if $auth.user}
      <p>You're signed in as {$auth.user.username}.</p>
      <button class="pill orange" on:click={join}>Join team</button>
    {:else}
      <p>Sign in or create an account to join it.</p>
      <SignIn/>
    {/if}
  {:else if step === 'failed'}
    <p role="alert">{error}</p>
    <div class="row">
      {#if error !== BROKEN}<button class="pill orange" on:click={join}>Try again</button>{/if}
      <a class="pill outline" href="/teams">See all teams</a>
    </div>
  {/if}
</StatusPage>

<style>
  p { max-width: 44ch; }
  .row { justify-content: center; }
</style>
