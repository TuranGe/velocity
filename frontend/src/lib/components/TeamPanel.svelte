<script>
  import { onMount, tick } from 'svelte';
  import UserAvatar from './UserAvatar.svelte';
  import CopyCode from './CopyCode.svelte';
  import { plural } from '$lib/utils/display';

  export let team;
  export let user;
  export let leader;
  export let close;
  export let leave;
  export let removeTeam;
  export let kick;
  export let changeRole;
  export let changePrivacy;
  export let transfer;
  export let busy;
  let panel;
  let choosing = false;
  let selection;
  let transferTo = '';

  onMount(() => {
    panel.focus({ preventScroll: true });
    // On narrow screens the panel takes the place of the list, which may have been scrolled.
    if (matchMedia('(max-width: 1099px)').matches) scrollTo({ top: 0, behavior: 'instant' });
  });

  async function choose() {
    choosing = true;
    transferTo = '';
    await tick();
    selection?.focus();
  }
</script>

<div class="management">
  <button class="back" on:click={close}>
    <svg width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" aria-hidden="true"><path d="m13 4-6 6 6 6"/></svg>
    All teams
  </button>
  <section class="panel stack" tabindex="-1" aria-label="Manage {team.name}" bind:this={panel}>
    <header>
      <h2>{team.name}</h2>
      <p class="muted"><span>{team.category}</span>, {team.members.length} {plural(team.members.length, 'member')}</p>
      <button class="round close" aria-label="Close team management" on:click={close}>
        <svg width="20" height="20" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4l12 12M4 16L16 4"/></svg>
      </button>
    </header>
    <div>
      <strong>Invite code</strong>
      {#if team.invite_code && !busy}
        <CopyCode compact code={team.invite_code}/>
        <p class="muted hint">Copies a link. Whoever opens it joins the team.</p>
      {:else}
        <p class="muted">{busy ? 'Updating…' : 'Reload the page to see it'}</p>
      {/if}
    </div>
    {#if leader}
      <label class="privacy">
        <span>
          <strong>Invite only</strong>
          <span class="muted">{team.invite_only
            ? 'People need the link or code to join. Only you and your moderators can see it.'
            : 'Everyone can see the code and join. Turning this on replaces the code.'}</span>
        </span>
        <input type="checkbox" role="switch" class="switch" checked={team.invite_only}
          disabled={busy} on:change={event => changePrivacy(team, event)}/>
      </label>
    {:else}
      <p class="muted">{team.invite_only ? 'Only the leader and moderators can see this code.' : 'Everyone can see the code and join.'}</p>
    {/if}
    <ul>
      {#each team.members as member (member.id)}
        {@const own = member.id === user.id}
        {@const role = member.role === 'member' ? 'moderator' : 'member'}
        <li>
          <div class="row">
            <UserAvatar user={member} size="36px" {own}/>
            <div class="name">
              <strong>{member.username}</strong>
              <p class="muted"><span>{member.role}</span>{own ? ', you' : ''}</p>
            </div>
          </div>
          {#if !own && (leader || member.role === 'member')}
            <div class="row">
              {#if leader}
                <button class="pill outline" disabled={busy} on:click={() => changeRole(team, member, role)}>Make {role}</button>
              {/if}
              <button class="pill danger" disabled={busy} on:click={() => kick(team, member)}>Remove</button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if leader}
      {#if choosing}
        <form class="stack" on:submit|preventDefault={() => transfer(team, transferTo)}>
          <label>Choose a new leader
            <select class="ui-field" bind:this={selection} bind:value={transferTo} required>
              <option value="">Select a member</option>
              {#each team.members.filter(m => m.id !== user.id) as member}
                <option value={member.id}>{member.username}</option>
              {/each}
            </select>
          </label>
          <div class="row">
            <button type="button" class="pill outline" on:click={() => choosing = false}>Cancel</button>
            <button class="pill solid" disabled={busy || !transferTo}>Transfer leadership</button>
          </div>
        </form>
      {:else}
        <div class="row controls">
          {#if team.members.length > 1}
            <button class="pill outline" on:click={choose}>Transfer leadership</button>
          {/if}
          <button class="pill danger" disabled={busy} on:click={() => removeTeam(team)}>Delete team</button>
        </div>
      {/if}
    {/if}
    <button class="pill outline" disabled={busy} on:click={() => leader && team.members.length > 1 ? choose() : leave(team)}>Leave team</button>
    {#if choosing}<p class="muted">Transfer leadership before leaving the team.</p>{/if}
  </section>
</div>

<style>
  .management { min-width: 0; }
  .back { display: flex; align-items: center; gap: 8px; margin-bottom: 20px; font-weight: 600; }
  section { padding: 26px 26px 28px; gap: 20px; }
  header { position: relative; padding-right: 40px; }
  header h2 { font-size: 26px; margin-bottom: 4px; }
  .close { position: absolute; right: -10px; top: -8px; }
  .hint { margin-top: 8px; }
  p span { text-transform: capitalize; }
  ul { border-bottom: 1px solid var(--line); }
  li { display: grid; gap: 10px; padding: 10px 0 14px; min-height: 64px; border-top: 1px solid var(--line); }
  .name { flex: 1; line-height: 1.3; }
  .row .pill { padding-inline: 14px; }
  .controls .pill { flex-basis: 130px; }
  .controls .outline { flex-basis: 180px; }
  @media (min-width: 1100px) {
    .management { position: sticky; top: 16px; }
    section { max-height: calc(100dvh - 32px); overflow-y: auto; }
    .back { display: none; }
  }
</style>
