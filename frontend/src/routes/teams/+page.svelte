<script>
  import { onMount, tick } from 'svelte';
  import { auth, fetchTeams, createTeam, joinTeamByCode, leaveTeam, deleteTeam, transferLeadership, kickMember, updateMemberRole, setTeamInviteOnly } from '$lib/stores/api';
  import { toast } from '$lib/stores/toast';
  import UserAvatar from '$lib/components/UserAvatar.svelte';
  import Modal from '$lib/components/Modal.svelte';
  import TeamDial from '$lib/components/TeamDial.svelte';
  import TeamPanel from '$lib/components/TeamPanel.svelte';
  import CopyCode from '$lib/components/CopyCode.svelte';
  import SearchField from '$lib/components/SearchField.svelte';
  import SignIn from '$lib/components/SignIn.svelte';
  import { plural } from '$lib/utils/display';
  import { inviteCode, inviteLink } from '$lib/utils/invite';

  const categories = ['general', 'productivity', 'study', 'work', 'gaming', 'social'];
  const colors = { Orange: '#f4551b', Purple: '#8b5cf6', Blue: '#06b6d4', Green: '#10b981', Red: '#ef4444', Yellow: '#eab308', Pink: '#ec4899' };
  const roles = { leader: 'you lead this team', moderator: 'you moderate this team', member: "you're a member" };
  let opener;
  let heading;
  let changing = false;
  let formError = '';
  let teams = [];
  let loading = true;
  let activeCategory = 'all';
  let searchQuery = '';

  let showCreate = false;
  let showJoin   = false;
  let showManage = null;
  let leaveConfirmTeam = null;
  let deleteConfirmTeam = null;

  let newName = '', newColor = colors.Orange, newCategory = 'general', newInviteOnly = false, creating = false;
  let joinCode = '', joining = false;
  let savingInviteOnly = false;

  $: user = $auth.user;
  $: filtered = teams.filter(t =>
    (activeCategory === 'all' || t.category === activeCategory) &&
    (!searchQuery || t.name.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  onMount(loadTeams);

  async function loadTeams() {
    loading = true;
    try {
      const data = await fetchTeams();
      teams = data.teams;
      return true;
    } catch(e) { toast.error("Failed to load teams"); return false; }
    finally { loading = false; }
  }

  function myRole(team) {
    if (!user) return null;
    return team.members?.find(m => m.id === user.id)?.role || null;
  }
  function canManage(team) { return ['leader', 'moderator'].includes(myRole(team)); }

  // Shows the open Manage panel the latest data, or closes it if it's no longer ours.
  function refreshManage() {
    const current = showManage && teams.find(t => t.id === showManage.id);
    showManage = current && canManage(current) ? current : null;
  }

  // After a change to the members. It may have replaced the code of an invite-only team,
  // so the old one goes first, and stays gone if the new data can't be loaded.
  async function reloadAfterMemberChange(team) {
    teams = teams.map(t => t.id === team.id && t.invite_only ? { ...t, invite_code: undefined } : t);
    refreshManage();
    if (await loadTeams()) refreshManage();
    else showManage = null;
  }

  async function handleCreate() {
    if (busy || !newName.trim()) return;
    formError = '';
    creating = true;
    try {
      const data = await createTeam(newName.trim(), newColor, newCategory, newInviteOnly);
      if (data.team.invite_only) {
        toast.success(`Team "${data.team.name}" created! You'll find the invite link under Manage.`);
      } else {
        const copied = await navigator.clipboard?.writeText(inviteLink(location.origin, data.invite_code)).then(() => true, () => false);
        toast.success(`Team "${data.team.name}" created! ` + (copied ? 'Invite link copied.' : `Invite code: ${data.invite_code}`));
      }
      showCreate = false; newName = ''; newColor = colors.Orange; newCategory = 'general'; newInviteOnly = false;
      if (await loadTeams()) refreshManage();
    } catch (e) {
      if (showCreate || showJoin) formError = e.message;
      else toast.error(e.message, undefined, e.code);
    }
    finally { creating = false; }
  }

  async function handleJoin() {
    if (busy || !joinCode.trim()) return;
    const code = inviteCode(joinCode);
    formError = code ? '' : 'This is not an invite link or code';
    if (!code) return;
    joining = true;
    try {
      const data = await joinTeamByCode(code);
      toast.success(`Joined "${data.team.name}"!`);
      showJoin = false; joinCode = '';
      if (await loadTeams()) refreshManage();
    } catch (e) {
      if (showCreate || showJoin) formError = e.message;
      else toast.error(e.message, undefined, e.code);
    }
    finally { joining = false; }
  }

  $: busy = changing || savingInviteOnly || creating || joining || loading;
  $: if (!showManage && opener) restoreFocus(opener);

  async function restoreFocus(button) {
    opener = null;
    await tick();
    (button.isConnected ? button : heading)?.focus();
  }

  function manage(team, button) {
    opener = button;
    showManage = showManage?.id === team.id ? null : team;
  }

  async function change(action, ...args) {
    if (busy) return;
    changing = true;
    try { await action(...args); }
    finally { changing = false; }
  }

  function confirmTeam(team, deleting = false) {
    formError = '';
    if (deleting) deleteConfirmTeam = team;
    else leaveConfirmTeam = team;
  }

  async function confirmExit(team, deleting) {
    try {
      if (deleting) await deleteTeam(team.id);
      else await leaveTeam(team.id);
      toast.success(deleting ? 'Team deleted' : 'You left ' + team.name);
      leaveConfirmTeam = deleteConfirmTeam = null;
      if (showManage?.id === team.id) showManage = null;
      teams = teams.filter(t => t.id !== team.id);
      await loadTeams();
      refreshManage();
    } catch (e) {
      if (deleteConfirmTeam || leaveConfirmTeam) formError = e.message;
      else toast.error(e.message, undefined, e.code);
    }
  }

  async function handleKick(team, member) {
    try {
      await kickMember(team.id, member.id);
      toast.success(`${member.username} removed from team`);
      await reloadAfterMemberChange(team);
    } catch(e) { toast.error(e.message, undefined, e.code); }
  }

  async function handleRoleChange(team, member, role) {
    try {
      await updateMemberRole(team.id, member.id, role);
      toast.success(`${member.username} is now ${role}`);
      await reloadAfterMemberChange(team);
    } catch(e) { toast.error(e.message, undefined, e.code); }
  }

  async function handleInviteOnly(team, event) {
    const box = event.currentTarget;
    savingInviteOnly = true;
    try {
      const { team: saved } = await setTeamInviteOnly(team.id, box.checked);
      // Shown right away, so that it is correct even if the reload below fails.
      teams = teams.map(({ invite_code, ...t }) => t.id === saved.id ? { ...t, ...saved } : { ...t, invite_code });
      toast.success(box.checked
        ? 'Invite only is on. The old invite link and code no longer work.'
        : 'The team is open. Everyone can see the invite link.');
    } catch(e) { toast.error(e.message, undefined, e.code); }
    await loadTeams();
    refreshManage();
    if (showManage) box.checked = showManage.invite_only; // also undoes a change that failed
    savingInviteOnly = false;
  }

  async function handleTransfer(team, transferTo) {
    if (!transferTo) return;
    try {
      await transferLeadership(team.id, transferTo);
      toast.success('Leadership transferred!');
      await reloadAfterMemberChange(team);
    } catch(e) { toast.error(e.message, undefined, e.code); }
  }

</script>

<svelte:head><title>Teams | Velocity</title></svelte:head>
<div class="page" class:managing={showManage}>
  <header class="row">
    <h1 tabindex="-1" bind:this={heading}>Find your crew</h1>
    {#if user}
      <div class="row">
        <button class="pill outline" disabled={busy} on:click={() => { formError = ''; showJoin = true; }}>Join with code</button>
        <button class="pill orange" disabled={busy} on:click={() => { formError = ''; showCreate = true; }}>Create team</button>
      </div>
    {:else}
      <div class="row">Sign in to create or join teams <SignIn/></div>
    {/if}
  </header>
  <div class="filters">
    <div class="segments" role="group" aria-label="Category">
      {#each ['all', ...categories] as category}
        <button aria-pressed={category === activeCategory} on:click={() => activeCategory = category}>{category}</button>
      {/each}
    </div>
    <SearchField label="Search teams" bind:value={searchQuery}/>
  </div>
  <div class="workspace">
    <div class="cards">
      {#if loading && !teams.length}
        <p role="status">Loading teams…</p>
      {:else if !filtered.length}
        <p role="status">No teams found.</p>
      {/if}
      {#each filtered as team (team.id)}
        {@const role = myRole(team)}
        {@const selected = showManage?.id === team.id}
        {@const sessions = team.members.reduce((sum, m) => sum + m.sessions, 0)}
        <article class="panel stack" class:selected>
          <div class="identity">
            <TeamDial color={team.color}/>
            <div>
              <h2>{team.name}</h2>
              <p class="muted"><span>{team.category}</span>{role ? ', ' + roles[role] : ''}</p>
            </div>
          </div>
          <div class="row members">
            <div class="avatars">
              {#each team.members.slice(0,5) as member}
                <span title={member.username}><UserAvatar user={member} size="30px"/></span>
              {/each}
              {#if team.members.length > 5}+{team.members.length - 5}{/if}
            </div>
            <div><strong>{sessions}</strong> <span class="muted">{plural(sessions,'session')}</span></div>
          </div>
          <footer class="row">
            {#if team.invite_only}
              <span class="row muted">
                <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.5" fill="none" aria-hidden="true">
                  <rect x="3" y="7" width="10" height="7" rx="2"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/>
                </svg>
                Invite only
              </span>
            {:else if team.invite_code}
              <CopyCode code={team.invite_code}/>
            {/if}
            {#if canManage(team)}
              <button class="pill solid" aria-expanded={selected} on:click={event => manage(team, event.currentTarget)}>Manage</button>
            {:else if role}
              <button class="pill outline" disabled={busy} on:click={() => confirmTeam(team)}>Leave</button>
            {:else if user && !team.invite_only && team.invite_code}
              <button class="pill outline" disabled={busy} on:click={() => { joinCode = team.invite_code; handleJoin(); }}>Join</button>
            {/if}
          </footer>
        </article>
      {/each}
    </div>
    {#if showManage}
      {#key showManage.id}
        <TeamPanel team={showManage} {user} {busy} leader={myRole(showManage) === 'leader'}
          close={() => showManage = null} leave={team => confirmTeam(team)}
          removeTeam={team => confirmTeam(team, true)} changePrivacy={handleInviteOnly}
          kick={(...args) => change(handleKick, ...args)} changeRole={(...args) => change(handleRoleChange, ...args)}
          transfer={(...args) => change(handleTransfer, ...args)}/>
      {/key}
    {/if}
  </div>
</div>

<Modal show={showCreate} label="Create team" on:close={() => showCreate = false}>
  <h2>Create team</h2>
  <form class="stack" on:submit|preventDefault={handleCreate}>
    <label>Team name<input class="ui-field" required maxlength="40" bind:value={newName}/></label>
    <label>Category
      <select class="ui-field" bind:value={newCategory}>
        {#each categories as category}<option value={category}>{category}</option>{/each}
      </select>
    </label>
    <div class="row colors" role="group" aria-label="Team color">
      {#each Object.entries(colors) as [name, color]}
        <button type="button" class="round" style:background={color} aria-label={name} aria-pressed={newColor === color} on:click={() => newColor = color}>
          {#if newColor === color}
            <svg width="24" height="24" aria-hidden="true"><path d="m4 12 5 5 11-11" stroke="#111" stroke-width="3" fill="none"/></svg>
          {/if}
        </button>
      {/each}
    </div>
    <label class="privacy">
      <span><strong>Invite only</strong>People need the link or code to join. Only you and your moderators can see it.</span>
      <input class="switch" type="checkbox" role="switch" bind:checked={newInviteOnly}/>
    </label>
    <div class="identity">
      <TeamDial color={newColor}/>
      <div><strong>{newName.trim() || 'Team name'}</strong><p class="muted"><span>{newCategory}</span>{newInviteOnly ? ', invite only' : ''}</p></div>
    </div>
    {#if formError}<p role="alert">{formError}</p>{/if}
    <div class="row">
      <button class="pill outline" type="button" on:click={() => showCreate = false}>Cancel</button>
      <button class="pill orange" disabled={busy || !newName.trim()}>{creating ? 'Creating…' : 'Create team'}</button>
    </div>
  </form>
</Modal>

<Modal show={showJoin} label="Join with code" on:close={() => showJoin = false}>
  <h2>Join with code</h2>
  <form class="stack" on:submit|preventDefault={handleJoin}>
    <label>Invite link or code<input class="ui-field" maxlength="300" autocomplete="off" required bind:value={joinCode}/></label>
    {#if formError}<p role="alert">{formError}</p>{/if}
    <div class="row">
      <button class="pill outline" type="button" on:click={() => showJoin = false}>Cancel</button>
      <button class="pill orange" disabled={busy || !joinCode.trim()}>{joining ? 'Joining…' : 'Join'}</button>
    </div>
  </form>
</Modal>

{#if deleteConfirmTeam || leaveConfirmTeam}
  {@const team = deleteConfirmTeam || leaveConfirmTeam}
  {@const action = deleteConfirmTeam ? 'Delete' : 'Leave'}
  <Modal show label="{action} team" on:close={() => deleteConfirmTeam = leaveConfirmTeam = null}>
    <h2>{action} {team.name}?</h2>
    {#if formError}<p role="alert">{formError}</p>{/if}
    {#if deleteConfirmTeam || myRole(team) === 'leader'}
      <p>This will permanently delete the team and its tasks.</p>
    {/if}
    <div class="row">
      <button class="pill outline" on:click={() => deleteConfirmTeam = leaveConfirmTeam = null}>Cancel</button>
      <button class="pill danger" disabled={busy} on:click={() => change(confirmExit, team, !!deleteConfirmTeam)}>{action} team</button>
    </div>
  </Modal>
{/if}

<style>
  header, .members, footer { justify-content: space-between; }
  header { gap: 20px; }
  header .pill { min-height: 48px; }
  .segments button { flex-shrink: 0; }
  .segments button, .identity span, select, option { text-transform: capitalize; }
  .workspace { display: grid; align-items: start; gap: 28px; grid-template-columns: minmax(0, 1fr); }
  .cards { min-width: 0; display: grid; gap: 24px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  article {
    padding: 22px 22px 18px;
    gap: 16px;
    border-radius: 26px;
    box-shadow: inset 0 2px var(--light-edge), inset 0 -3px var(--shadow-edge), 0 16px 26px -18px var(--shade);
  }
  .selected { outline: 3px solid var(--focus); }
  .identity { display: flex; align-items: center; gap: 14px; }
  .identity h2 { font-size: 20px; line-height: 1.25; }
  .avatars { display: flex; align-items: center; gap: 2px; }
  .avatars span { border: 2px solid var(--panel); border-radius: 50%; }
  .avatars span + span { margin-left: -9px; }
  footer { margin-top: auto; min-height: 59px; padding-top: 14px; border-top: 1px solid var(--line); }
  footer .pill { flex: none; margin-left: auto; }
  .colors { gap: 8px; }
  @media (min-width: 1100px) {
    .managing .workspace { grid-template-columns: minmax(0, 1fr) min(34vw, 380px); }
    .managing .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 1099px) {
    .managing :is(header, .filters, .cards) { display: none; }
    .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 768px) {
    header .row { width: 100%; }
    header .pill { flex: 1; padding: 0 8px; }
    .filters { flex-direction: column-reverse; }
    .cards { grid-template-columns: 1fr; gap: 18px; }
  }
</style>
