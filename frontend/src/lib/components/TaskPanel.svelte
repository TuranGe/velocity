<script>
  import { onMount } from 'svelte';
  import { tasks } from '$lib/stores/tasks';
  import { auth, fetchRemoteTasks, createRemoteTask, deleteRemoteTask } from '$lib/stores/api';
  import Modal from './Modal.svelte';
  import NavAuthModal from './NavAuthModal.svelte';
  import { timer } from '$lib/stores/timer';
  import { frequentTasks } from '$lib/stores/frequentTasks';
  import { toast } from '$lib/stores/toast';
  import { isFocus } from '$lib/utils/modes';

  let showAuth = false;
  let newTaskText = '';
  let newTaskMinutes = 25;
  let loading = false;

  onMount(() => {
    if ($auth.user) syncTasksFromBackend();
  });

  async function syncTasksFromBackend() {
    try {
      loading = true;
      const data = await fetchRemoteTasks();
      tasks.setFromRemote(data.tasks.map(t => ({
        id: t.id,
        text: t.text,
        done: !!t.done,
        selected: false,
        pomodoros: t.pomodoros,
        createdAt: t.created_at * 1000,
      })));
    } catch (e) {
      console.warn('Could not sync tasks:', e.message);
    } finally {
      loading = false;
    }
  }

  $: quickSuggestions = (() => {
    const activeNorms = new Set($tasks.filter(t => !t.done).map(t => t.text.trim().toLowerCase()));
    const filter = newTaskText.trim().toLowerCase();
    return $frequentTasks
      .filter(f => f.count >= 2 && !activeNorms.has(f.norm))
      .filter(f => !filter || f.norm.includes(filter))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  })();

  let managing = false;
  let removeError = '';
  let adding = false;
  $: locked = $timer.status === 'running' || $timer.status === 'paused';
  $: selected = $tasks.filter(task => task.selected && !task.done);
  $: sortedTasks = [...$tasks].sort((a, b) => rank(a) - rank(b));

  function rank(task) {
    return task.done ? 2 : task.selected ? 0 : 1;
  }

  function adjust(step) {
    newTaskMinutes = Math.min(480, Math.max(1, Math.round(newTaskMinutes || 0) + step));
  }

  async function add(text, minutes) {
    if (!$auth.user) {
      showAuth = true;
      return;
    }
    text = text.trim();
    if (!text) return toast.warn('Enter a task name');
    if (adding || loading || !Number.isInteger(minutes) || minutes < 1 || minutes > 480) return;

    adding = true;
    newTaskText = '';
    newTaskMinutes = 25;
    frequentTasks.record(text, minutes);
    try {
      const { task } = await createRemoteTask(text, minutes);
      tasks.addFromRemote({ id: task.id, text: task.text, done: false, durationMinutes: task.pomodoros, createdAt: Date.now() });
    } catch {
      tasks.add(text, minutes);
      toast.warn('Task saved on this device only');
    } finally {
      adding = false;
    }
  }

  async function remove(id) {
    removeError = '';
    const ids = id == null ? $tasks.map(task => task.id) : [id];
    if (id == null) tasks.clear();
    else tasks.remove(id);
    if (!$tasks.length) managing = false;
    if ($auth.user) {
      for (const taskId of ids) {
        try { await deleteRemoteTask(taskId); }
        catch {
          const message = 'Could not remove the task from your account';
          if (managing) removeError = message;
          else toast.error(message);
        }
      }
    }
  }
</script>

<section aria-label="Tasks">
  <div class="intro">
    <h1>Build faster. Stay in flow.</h1>
    <p>
      {#if selected.length && !isFocus($timer.mode)}
        Task progress is paused during breaks.
      {:else if selected.length === 1}
        This session counts towards “{selected[0].text}”.
      {:else if selected.length}
        This session counts towards {selected.length} selected tasks.
      {:else}
        Select tasks to track your time.
      {/if}
    </p>
  </div>
  <ul aria-label="Tasks">
    {#each sortedTasks as task (task.id)}
      {@const spent = task.done ? task.durationMinutes : Math.min(task.durationMinutes, task.spentMinutes)}
      <li>
        <button class="task" class:done={task.done} disabled={locked || task.done}
          aria-pressed={task.selected && !task.done} on:click={() => tasks.toggleSelected(task.id)}>
          <span class="check" aria-hidden="true">
            {#if task.done}
              <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7.5l3 3 5.5-6.5"/></svg>
            {/if}
          </span>
          <span class="name">
            <span>{task.text}</span>
            <span class="track"><i style:width="{100 * spent / task.durationMinutes}%"></i></span>
          </span>
          <span class="time">{Math.floor(spent)} of {task.durationMinutes} min</span>
        </button>
      </li>
    {:else}
      <li class="empty">{loading ? 'Loading tasks…' : 'No tasks yet.'}</li>
    {/each}
  </ul>
  {#if $tasks.length}
    <div class="summary">
      <span>{$tasks.filter(task => task.done).length} of {$tasks.length} done</span>
      <button on:click={() => { removeError = ''; managing = true; }}>Edit list</button>
    </div>
  {/if}
  <form on:submit|preventDefault={() => add(newTaskText, newTaskMinutes)}>
    <label>New task
      <input class="ui-field" placeholder={$auth.user ? "What are you working on?" : "Sign in to add tasks"} disabled={!$auth.user} required maxlength="80" bind:value={newTaskText}/>
    </label>
    <div class="duration">
      <label>Minutes
        <input class="ui-field" type="number" required min="1" max="480" bind:value={newTaskMinutes}/>
      </label>
      <div class="steps">
        <button type="button" aria-label="Subtract five minutes" on:click={() => adjust(-5)}>−5</button>
        <button type="button" aria-label="Add five minutes" on:click={() => adjust(5)}>+5</button>
      </div>
    </div>
    {#if $auth.user}
      <button class="solid" disabled={adding || loading}>Add</button>
    {:else}
      <button class="solid" type="button" on:click={() => showAuth = true}>Sign in</button>
    {/if}
  </form>
  {#if $auth.user && !loading && quickSuggestions.length}
    <div class="suggestions" role="group" aria-label="Frequent tasks">
      {#each quickSuggestions as item}
        <button disabled={adding} on:click={() => add(item.text, Math.min(480, item.durationMinutes || 25))}>
          + {item.text} · {item.durationMinutes} min
        </button>
      {/each}
    </div>
  {/if}
</section>

<NavAuthModal bind:show={showAuth}/>
<Modal show={managing} label="Edit list" on:close={() => managing = false}>
  <h2>Edit list</h2>
  {#each sortedTasks as task (task.id)}
    <div class="remove">
      {task.text}
      <button on:click={() => remove(task.id)}>Delete</button>
    </div>
  {/each}
  {#if removeError}<p role="alert">{removeError}</p>{/if}
  <div class="choices">
    <button class="clear" on:click={() => remove()}>Delete all</button>
    <button class="solid" on:click={() => managing = false}>Done</button>
  </div>
</Modal>

<style>
  section { position: relative; display: flex; flex-direction: column; gap: 28px; min-width: 0; overflow-wrap: anywhere; }
  h1 { font-size: clamp(34px, 3.34vw, 48px); line-height: 1.06; letter-spacing: -1.2px; }
  p { font-size: 18px; color: var(--muted); margin-top: 10px; }
  ul { list-style: none; border-bottom: 1px solid var(--line); }
  li { border-top: 1px solid var(--line); }
  .empty { padding: 24px 0; color: var(--muted); }
  .summary { display: flex; align-items: center; justify-content: space-between; margin-top: -20px; color: var(--muted); }
  .summary button { color: var(--ink); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
  .task { width: 100%; display: flex; align-items: center; gap: 16px; min-height: 72px; padding: 12px 0; text-align: left; }
  .check { flex: none; width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--muted); display: grid; place-items: center; }
  [aria-pressed=true] .check { border: 7px solid var(--focus); }
  .done .check { border: 0; background: var(--ink); color: var(--on-solid); }
  .name { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; font-size: 18px; font-weight: 600; }
  .done .name { text-decoration: line-through; }
  .time { min-width: clamp(86px, 100% - 246px, 104px); color: var(--muted); text-align: right; white-space: nowrap; }
  .track, i { display: block; border-radius: 2px; height: 4px; background: var(--rim); }
  i { background: var(--focus); }
  .done i { background: var(--ink); }
  form, .suggestions { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; }
  label { display: grid; min-width: 0; gap: 6px; font-weight: 600; }
  form > label { flex: 1 1 200px; }
  form .solid { min-height: 48px; padding: 0 24px; border-radius: 12px; }
  .duration { position: relative; width: 96px; }
  .steps {
    display: flex;
    visibility: hidden;
    position: absolute;
    inset: 100% 0 auto;
    padding: 4px;
    background: var(--panel);
    box-shadow: var(--shadow-md);
    border-radius: 12px;
    z-index: 1;
  }
  .duration:focus-within .steps, .duration:hover .steps { visibility: visible; }
  .steps button:hover { background: var(--key); border-radius: 22px; }
  .suggestions button { background: var(--panel); border-radius: 22px; padding: 0 14px; }
  .remove { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .remove button { flex: none; color: var(--accent-text); }
  .choices { display: flex; gap: 12px; }
  .choices > * { flex: 1; border-radius: 22px; }
  .clear { border: 1.5px solid var(--accent-text); color: var(--accent-text); font-weight: 600; }
  @media (max-width: 768px) {
    section { padding: 0 4px; }
    .intro { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
  }
  @media (max-width: 359px) {
    .task { gap: 10px; }
    .time { min-width: 86px; font-size: 14px; }
  }
</style>
