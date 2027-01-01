<script>
  export let user;
  export let own = false;
  export let size = '34px';
</script>

<span class:own style:--size={size} aria-hidden="true">
  {#if user.profile_image}
    <img src={user.profile_image} alt="" />
  {:else}
    {Array.from(user.username || '?')[0].toUpperCase()}
  {/if}
</span>

<style>
  span {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--size);
    height: var(--size);
    overflow: hidden;
    border-radius: 50%;
    background: var(--dial);
    color: var(--marks);
    font-size: max(13px, calc(var(--size) * .43));
    font-weight: 700;
  }
  .own { background: var(--focus); color: var(--on-accent); }
  img { width: 100%; height: 100%; object-fit: cover; }
</style>
