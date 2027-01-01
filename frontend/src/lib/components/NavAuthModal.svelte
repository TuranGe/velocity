<script>
  import Modal from './Modal.svelte';
  import { auth } from '$lib/stores/api';
  import { toast } from '$lib/stores/toast';
  import { createEventDispatcher } from 'svelte';

  export let show = false;
  export let initialMode = 'login';

  const dispatch = createEventDispatcher();

  let authMode = initialMode;
  let email = '', password = '', username = '', confirmPassword = '';
  let authLoading = false;
  let authError = '';

  $: if (show) { authMode = initialMode; authError = ''; }

  function close() { show = false; dispatch('close'); }

  async function handleAuth() {
    if (authLoading) return;
    authError = '';
    if (authMode === 'register') {
      if (!username.trim() || !email.trim() || !password) { authError = "All fields required"; return; }
      if (password !== confirmPassword) { authError = "Passwords do not match"; return; }
    } else {
      if (!email.trim() || !password) { authError = "Email and password required"; return; }
    }
    authLoading = true;
    try {
      if (authMode === 'register') {
        await auth.register(username.trim(), email.trim(), password);
        toast.success(`Welcome, ${username}!`);
      } else {
        const u = await auth.login(email.trim(), password);
        toast.success(`Welcome back, ${u.username}!`);
      }
      close();
    } catch(e) { authError = e.message; }
    finally { authLoading = false; }
  }

  async function handleDiscordOAuth() {
    authError = '';
    try { await auth.startDiscord(); }
    catch (e) { authError = e.message; }
  }
</script>

<Modal {show} label="Account" on:close={close}>
  <button class="round close" aria-label="Close" on:click={close}>
    <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4l12 12M4 16L16 4"/></svg>
  </button>
  <div class="auth-tabs">
    <button class:active={authMode === 'login'} on:click={() => { authMode = 'login'; authError = ''; }}>Sign in</button>
    <button class:active={authMode === 'register'} on:click={() => { authMode = 'register'; authError = ''; }}>Register</button>
  </div>
  <form on:submit|preventDefault={handleAuth}>
    {#if authMode === 'register'}
      <input class="ui-field" bind:value={username} aria-label="Username" placeholder="Username" maxlength="20" autocomplete="username"/>
    {/if}
    <input class="ui-field" bind:value={email} type="email" aria-label="Email" placeholder="Email" autocomplete="email"/>
    <input class="ui-field" bind:value={password} type="password" aria-label="Password" placeholder="Password"
      autocomplete={authMode === 'login' ? 'current-password' : 'new-password'}/>
    {#if authMode === 'register'}
      <input class="ui-field" bind:value={confirmPassword} type="password" aria-label="Confirm password" placeholder="Confirm password" autocomplete="new-password"/>
    {/if}
    {#if authError}<p role="alert">{authError}</p>{/if}
    <button class="solid" disabled={authLoading}>{authLoading ? 'Please wait…' : authMode === 'login' ? 'Sign in' : 'Create account'}</button>
  </form>
  <p>or continue with</p>
  <button class="discord" on:click={handleDiscordOAuth}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M20.317 4.492c-1.53-.69-3.17-1.2-4.885-1.49a.075.075 0 0 0-.079.036c-.21.369-.444.85-.608 1.23a18.566 18.566 0 0 0-5.487 0 12.36 12.36 0 0 0-.617-1.23A.077.077 0 0 0 8.562 3c-1.714.29-3.354.8-4.885 1.491a.07.07 0 0 0-.032.027C.533 9.093-.32 13.555.099 17.961a.08.08 0 0 0 .031.055 20.03 20.03 0 0 0 5.993 2.98.078.078 0 0 0 .084-.026c.462-.62.874-1.275 1.226-1.963.021-.04.001-.088-.041-.104a13.201 13.201 0 0 1-1.872-.878.075.075 0 0 1-.008-.125c.126-.093.252-.19.372-.287a.075.075 0 0 1 .078-.01c3.927 1.764 8.18 1.764 12.061 0a.075.075 0 0 1 .079.009c.12.098.245.195.372.288a.075.075 0 0 1-.006.125c-.598.344-1.22.635-1.873.877a.075.075 0 0 0-.041.105c.36.687.772 1.341 1.225 1.962a.077.077 0 0 0 .084.028 19.963 19.963 0 0 0 6.002-2.981.076.076 0 0 0 .032-.054c.5-5.094-.838-9.52-3.549-13.442a.06.06 0 0 0-.031-.028z"/></svg> Discord
  </button>
</Modal>

<style>
  .auth-tabs { display: flex; gap: 12px; padding-right: 30px; }
  .auth-tabs button { flex: 1; }
  .active { font-weight: 700; border-bottom: 3px solid var(--focus); }
  form { display: grid; gap: 12px; }
  p { text-align: center; }
  .discord { background: var(--key); display: flex; align-items: center; justify-content: center; gap: 8px; border-radius: 24px; }
</style>
