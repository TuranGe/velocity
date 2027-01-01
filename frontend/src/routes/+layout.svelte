<script>
  import '../app.css';
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { theme } from '$lib/stores/theme';
  import { timer } from '$lib/stores/timer';
  import Navbar from '$lib/components/Navbar.svelte';
  import Toaster from '$lib/components/Toaster.svelte';
  import WeeklySummaryModal from '$lib/components/WeeklySummaryModal.svelte';
  import { initGSAP, reducedMotion } from '$lib/utils/gsap';
  import { auth, pageOwner, userStats, recordSession, updateRemoteTask } from '$lib/stores/api';
  import { tasks } from '$lib/stores/tasks';
  import { toast } from '$lib/stores/toast';
  import { isFocus } from '$lib/utils/modes';
  import {
    notifyTimerComplete, notifyTaskComplete, notifyLongBreakSuggestion,
    isNotificationSupported, getPermission, requestNotificationPermission
  } from '$lib/utils/notifications';

  let gsap;
  let wipeEl;
  let isWiping = false;

  function toggleTheme() {
    if (isWiping) return;
    if (!gsap || reducedMotion()) return theme.toggle();
    isWiping = true;
    wipeEl.style.display = 'block';
    gsap.fromTo(wipeEl,
      { scaleX: 0, transformOrigin: 'left center' },
      { scaleX: 1, duration: 0.35, ease: 'power3.in',
        onComplete: () => {
          theme.toggle();
          gsap.fromTo(wipeEl,
            { scaleX: 1, transformOrigin: 'right center' },
            { scaleX: 0, duration: 0.35, ease: 'power3.out',
              onComplete: () => { wipeEl.style.display = 'none'; isWiping = false; }
            });
        }
      });
  }

  function launchConfetti() {
    if (reducedMotion()) return;
    const colors = ['#f97316','#fb923c','#fbbf24','#34d399','#60a5fa','#a78bfa','#f472b6'];
    const count = 60;
    const container = document.body;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      el.style.cssText = `
        position:fixed;
        pointer-events:none;
        z-index:9999;
        width:${6 + Math.random() * 8}px;
        height:${6 + Math.random() * 8}px;
        background:${colors[Math.floor(Math.random() * colors.length)]};
        border-radius:${Math.random() > 0.5 ? '50%' : '2px'};
        left:${20 + Math.random() * 60}%;
        top:60%;
        opacity:1;
      `;
      container.appendChild(el);
      const tx = (Math.random() - 0.5) * 300;
      const ty = -(100 + Math.random() * 300);
      const rot = (Math.random() - 0.5) * 720;
      el.animate([
        { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${tx}px,${ty}px) rotate(${rot}deg)`, opacity: 0 }
      ], { duration: 900 + Math.random() * 600, easing: 'cubic-bezier(0,0.9,0.57,1)', fill: 'forwards' })
        .onfinish = () => el.remove();
    }
  }

  const NOTIF_PROMPT_KEY = 'velocity-notif-prompt-shown';
  function maybePromptNotifications() {
    if (!isNotificationSupported()) return;
    if (getPermission() !== 'default') return;
    if (localStorage.getItem(NOTIF_PROMPT_KEY)) return;
    localStorage.setItem(NOTIF_PROMPT_KEY, '1');

    toast.withAction(
      "Want notifications when the timer finishes?",
      { label: "Enable", onClick: () => requestNotificationPermission() },
      'info'
    );
  }

  // The layout survives route changes, so each elapsed minute is credited once.
  let credited = 0;
  let startedBy; // whose session is running; nobody else gets it after switching accounts
  function handleTick(state) {
    if (!state.elapsed) startedBy = $auth.user?.id;
    const minutes = Math.floor(state.elapsed / 60);
    const delta = minutes - credited;
    credited = minutes;
    if (delta > 0 && isFocus(state.mode) && $tasks.some(task => task.selected && !task.done)) {
      tasks.addIncrementalTime(delta);
      // $tasks still holds the old progress here: it follows once this subscriber has returned.
      for (const task of get(tasks)) {
        if (!task.selected || task.done || task.spentMinutes < task.durationMinutes) continue;
        tasks.markDone(task.id);
        launchConfetti();
        notifyTaskComplete(task.text);
        if ($auth.user) updateRemoteTask(task.id, { done: true }).catch(() => {});
      }
    }

    if (!state.lastCompleted) return;
    const { mode, duration } = state.lastCompleted;
    timer.clearLastCompleted();
    if ($auth.user && (!startedBy || startedBy === $auth.user.id)) {
      if (isFocus(mode)) userStats.optimisticIncrement(duration);
      recordSession(mode, duration).then(() => userStats.refresh()).catch(() => {});
    }
    notifyTimerComplete(mode);
    maybePromptNotifications();
    if (state.suggestLongBreak) {
      timer.clearLongBreakSuggestion();
      toast.info('Four focus sessions complete! Time for a long break.', 6000);
      notifyLongBreakSuggestion();
    }
  }

  onMount(() => {
    theme.init();
    auth.refresh().then(() => userStats.refresh());
    initGSAP().then(core => gsap = core.gsap);
    const stop = timer.subscribe(handleTick);
    const stopTheme = theme.subscribe(value => {
      document.querySelector('meta[name=theme-color]').content = value === 'light' ? '#dcded8' : '#151614';
    });
    return () => {
      stop();
      stopTheme();
      if (wipeEl) gsap?.killTweensOf(wipeEl);
    };
  });
</script>

<div class="theme-wipe" bind:this={wipeEl} aria-hidden="true"></div>
<Navbar {toggleTheme} />
<main>
  {#key $pageOwner}<slot />{/key}
</main>
<Toaster />
<WeeklySummaryModal />

<style>
  main { padding-bottom: var(--bottom-space); }
  .theme-wipe {
    position: fixed;
    inset: 0;
    display: none;
    background: var(--focus);
    pointer-events: none;
    z-index: 9999;
  }
</style>
