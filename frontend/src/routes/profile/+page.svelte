<script>
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import ProfileHeader from '$lib/components/ProfileHeader.svelte';
  import PercentDial from '$lib/components/PercentDial.svelte';
  import WeekChart from '$lib/components/WeekChart.svelte';
  import RecentSessions from '$lib/components/RecentSessions.svelte';
  import DiscordPanel from '$lib/components/DiscordPanel.svelte';
  import UserAvatar from '$lib/components/UserAvatar.svelte';
  import { plural } from '$lib/utils/display';
  import Modal from '$lib/components/Modal.svelte';
  import ShareCard from '$lib/components/ShareCard.svelte';
  import { auth, fetchMySessions, fetchTeams } from '$lib/stores/api';
  import { tasks } from '$lib/stores/tasks';
  import { toast } from '$lib/stores/toast';
  import { weeklyGoal } from '$lib/stores/weeklyGoal';
  import { getCachedProfilePhoto, setCachedProfilePhoto } from '$lib/utils/profilePhotoCache';
  import { computeWeeklyStats } from '$lib/utils/weeklyStats';
  import { resizePhoto } from '$lib/utils/resizePhoto';

  let user = $auth.user;
  let editing = false;
  let saving = false;
  let showAvatarModal = false;
  let photoError = '';
  let showShareCard = false;
  let bio = user?.bio || '';
  let profileImageUrl = user?.profile_image || getCachedProfilePhoto() || '';
  let usernameEdit = user?.username || '';
  let sessions;
  let teamCount;
  let fileInput;
  let loading = true;

  $: user = $auth.user;
  $: if (user && !editing && !saving) {
    bio = user.bio || '';
    profileImageUrl = user.profile_image || getCachedProfilePhoto() || '';
    usernameEdit = user.username || '';
    if (user.profile_image) setCachedProfilePhoto(user.profile_image);
  }

  onMount(() => {
    if (!user) { goto('/'); return; }
    fetchMySessions().then(data => sessions = data)
      .catch(() => toast.error('Could not load sessions.'))
      .finally(() => loading = false);
    fetchTeams().then(data => {
      teamCount = data.teams.filter(team => team.members.some(member => member.id === user.id)).length;
    }).catch(() => toast.error('Could not load teams.'));
  });

  function openAvatarModal() { photoError = ''; editing = true; showAvatarModal = true; }
  function clearPhoto() { profileImageUrl = ''; showAvatarModal = false; }
  function triggerFilePicker() { fileInput?.click(); }

  async function handlePhotoUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { photoError = 'Please select a valid image file.'; return; }
    try { profileImageUrl = await resizePhoto(file); }
    catch { photoError = 'This image could not be read.'; return; }
    showAvatarModal = false;
  }

  async function saveProfile() {
    if (!user) return;
    saving = true;
    try {
      const session = auth.session();
      const saved = await auth.updateProfile({
        username: usernameEdit.trim() !== user.username ? usernameEdit.trim() : undefined,
        bio: bio.trim(),
        profile_image: profileImageUrl || null,
      });
      if (session !== auth.session()) return;
      setCachedProfilePhoto(saved.profile_image || '');
      toast.success("Profile updated");
      editing = false;
      showAvatarModal = false;
    } catch (error) {
      toast.error(error.message, undefined, error.code);
    } finally { saving = false; }
  }

  function cancelEdit() {
    editing = false;
    showAvatarModal = false;
    bio = user?.bio || '';
    usernameEdit = user?.username || '';
    profileImageUrl = user?.profile_image || getCachedProfilePhoto() || '';
  }

  let editingGoal = false;
  let goalInputHours;
  function saveGoal() {
    weeklyGoal.setGoal(goalInputHours * 60);
    editingGoal = false;
  }

  $: weeklyTasks = $tasks.filter(task => task.done &&
    (task.doneAt ?? task.createdAt ?? 0) >= Date.now() - 7 * 86400000).length;
  $: week = computeWeeklyStats(sessions?.daily, weeklyTasks, sessions?.currentStreak);
  $: hours = Number((week.totalMinutes / 60).toFixed(1));
  $: target = Number(($weeklyGoal / 60).toFixed(2));
  $: person = { ...user, profile_image: profileImageUrl };
</script>

<svelte:head><title>Profile | Velocity</title></svelte:head>
{#if user}
  <div class="page">
    <ProfileHeader user={person} stats={sessions?.stats} {teamCount} streak={sessions?.currentStreak ?? '–'} editPhoto={openAvatarModal}>
      {#if editing}
        <form class="stack edit" on:submit|preventDefault={saveProfile}>
          <label>Username<input class="ui-field" bind:value={usernameEdit} required maxlength="20"/></label>
          <label>Bio<textarea class="ui-field" rows="3" bind:value={bio} maxlength="500"></textarea></label>
          <div class="row">
            <button class="pill outline" type="button" on:click={cancelEdit} disabled={saving}>Cancel</button>
            <button class="pill solid" disabled={saving || !usernameEdit.trim()}>{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </form>
      {:else}
        <div class="row actions">
          <button class="pill orange" disabled={!sessions} on:click={() => showShareCard = true}>
            <svg width="20" height="20" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true"><path d="M4 10v6h12v-6M10 12V3m-4 4 4-4 4 4"/></svg>
            Share
          </button>
          <button class="pill outline" on:click={() => editing = true}>
            <svg width="20" height="20" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true"><path d="m4 16 1-4 9-9 3 3-9 9-4 1ZM12 5l3 3"/></svg>
            Edit profile
          </button>
        </div>
      {/if}
    </ProfileHeader>
    {#if sessions}
      <div class="split">
        <section class="panel goal">
          <PercentDial value={week.totalMinutes} total={$weeklyGoal}/>
          <div>
            <h2>{hours} of {target} {plural(target,'hour')}</h2>
            <p class="muted">Weekly goal</p>
            {#if !editingGoal}
              <button class="pill outline" on:click={() => { goalInputHours = target; editingGoal = true; }}>Change goal</button>
            {/if}
          </div>
          {#if editingGoal}
            <form class="stack" on:submit|preventDefault={saveGoal}>
              <label>Hours per week
                <input class="ui-field" type="number" required min="0.25" max="168" step="any" bind:value={goalInputHours}/>
              </label>
              <div class="row">
                <button class="pill outline" type="button" on:click={() => editingGoal = false}>Cancel</button>
                <button class="pill solid">Save</button>
              </div>
            </form>
          {/if}
        </section>
        <WeekChart days={week.chartDays}/>
      </div>
    {/if}
    <div class="split">
      {#if sessions}
        <RecentSessions sessions={sessions.sessions}/>
      {:else}
        <p class="panel" role="status">{loading ? 'Loading sessions…' : 'Could not load sessions.'}</p>
      {/if}
      <DiscordPanel own discordId={user.discord_id}/>
    </div>
  </div>
  <Modal show={showAvatarModal} label="Profile photo" on:close={() => showAvatarModal = false}>
    <h2>Profile photo</h2>
    {#if photoError}<p role="alert">{photoError}</p>{/if}
    <UserAvatar user={person} own size="96px"/>
    <input bind:this={fileInput} type="file" accept="image/*" hidden on:change={handlePhotoUpload}/>
    <button class="pill solid" on:click={triggerFilePicker}>Choose photo</button>
    {#if profileImageUrl}<button class="pill danger" on:click={clearPhoto}>Remove photo</button>{/if}
    <button class="pill outline" on:click={() => showAvatarModal = false}>Close</button>
  </Modal>
  <ShareCard bind:show={showShareCard} username={user.username} profileImage={profileImageUrl} stats={week}/>
{/if}

<style>
  .actions button { min-height: 48px; }
  .edit { flex: 1 1 360px; }
  textarea { padding: 12px; resize: vertical; }
  .goal { display: flex; flex-direction: column; gap: 20px; align-items: center; text-align: center; }
  .goal p { margin: 10px 0; }
  .goal button { padding-inline: 16px; }
  .goal form { width: 100%; }
  @media (max-width: 768px) {
    .actions { width: 100%; }
    .goal { flex-flow: row wrap; text-align: left; }
    .goal > div { flex: 1; min-width: 0; }
  }
  @media (max-width: 370px) {
    .actions button, .goal button { padding-inline: 8px; }
    .goal { gap: 12px; }
  }
</style>
