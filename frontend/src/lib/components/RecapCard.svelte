<script>
  import { browser } from '$app/environment';
  import { plural } from '$lib/utils/display';
  export let username;
  export let profileImage;
  export let stats;
  export let period;
  let card;
  let width = 600;
  $: scale = Math.min(1, width / 600);
  $: max = Math.max(1, ...stats.chartDays.map(day => day.minutes));

  export async function png() {
    const { default: html2canvas } = await import('html2canvas');
    await document.fonts.ready;
    const canvas = await html2canvas(card, {
      scale: 2, width: 600, height: 320, useCORS: true, logging: false,
      onclone(doc, copy) {
        // The preview is scaled and clipped inside a modal on small screens.
        copy.style.transform = 'none';
        doc.body.appendChild(copy);
      }
    });
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not create image');
    return new File([blob], 'velocity-' + username + '-stats.png', { type: 'image/png' });
  }
</script>

<div class="preview" bind:clientWidth={width} style:height="{320 * scale}px">
  <article bind:this={card} style:transform="scale({scale})">
    <header>
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="13" fill="#f7f8f5"/>
        <path d="M14 14V1A13 13 0 0 1 26.36 18Z" fill="#f4551b"/>
      </svg>
      <strong>Velocity</strong>
      <span>{period}</span>
    </header>
    <div class="person">
      {#if profileImage}<img src={profileImage} alt=""/>{/if}
      <strong>{username}</strong>
    </div>
    <div class="summary">
      <div class="details">
        <b style:font-size="{Math.min(48, 370 / stats.totalHours.length)}px">{stats.totalHours}</b>
        <p>focused</p>
        <p>{stats.totalSessions} {plural(stats.totalSessions, 'session')}</p>
        <p>{stats.tasksCompleted} {plural(stats.tasksCompleted, 'task')} done</p>
        <p>{stats.currentStreak} day streak</p>
      </div>
      <div class="chart">
        {#each stats.chartDays as day}
          <div>
            <small>{day.minutes}</small>
            <i style:height="{Math.max(3, 100 * day.minutes / max)}px" class:today={day.isToday}></i>
            {day.label}
          </div>
        {/each}
      </div>
    </div>
    <footer><span>{browser ? location.host : ''}</span>Minutes per day</footer>
  </article>
</div>

<style>
  .preview { width: 100%; max-width: 600px; margin: auto; overflow: hidden; border-radius: 16px; }
  article {
    transform-origin: top left;
    width: 600px;
    height: 320px;
    padding: 22px 28px;
    background: #1b1c1a;
    color: #f7f8f5;
    font-size: 16px;
    line-height: 1.35;
    overflow: hidden;
    white-space: nowrap;
  }
  header, .person, .summary, footer { display: flex; align-items: center; gap: 10px; }
  header { font-size: 22px; }
  header span { margin-left: auto; color: #d3d5ce; font-size: 17px; }
  .person { margin: 14px 0 8px; font-size: 21px; height: 34px; }
  .person strong, footer span { overflow: hidden; text-overflow: ellipsis; }
  img { width: 34px; height: 34px; border-radius: 50%; }
  .summary { height: 154px; gap: 20px; align-items: end; }
  .details { width: 240px; overflow: hidden; }
  b { display: block; color: #ff7a45; line-height: 1.1; }
  p:first-of-type { margin-bottom: 8px; color: #d3d5ce; }
  .chart { display: flex; align-items: end; flex: 1; gap: 6px; font-size: 14px; }
  .chart div { width: 35px; text-align: center; }
  small { font-size: 13px; }
  i { display: block; background: #eceee9; border-radius: 6px 6px 2px 2px; margin: 5px 0; }
  .today { background: #f4551b; }
  footer { margin-top: 12px; padding-top: 8px; border-top: 1px solid #565853; justify-content: space-between; font-size: 14px; color: #d3d5ce; }
</style>
