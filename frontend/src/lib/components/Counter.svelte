<script>
  import { counterDigits } from '$lib/utils/display';
  export let label;
  export let value;
  export let minimum;
  $: digits = counterDigits(value, minimum);
</script>

<div class="counter">
  {label}
  <span class="sr-only">{value}</span>
  <div aria-hidden="true" style:--count={digits.length}>
    {#each digits as digit}<b>{digit}</b>{/each}
  </div>
</div>

<style>
  .counter { max-width: 100%; font-size: 18px; font-weight: 600; }
  .counter div {
    display: flex;
    gap: 4px;
    width: fit-content;
    margin-top: 12px;
    padding: 8px;
    border-radius: 14px;
    background: var(--recess);
    box-shadow: inset 0 2px 5px #0005;
    font-size: min(var(--digit, 92px), (100cqw - 16px - 4px * var(--count)) / var(--count) / .74);
    line-height: 1;
  }
  b {
    display: grid;
    place-items: center;
    width: .74em;
    height: 1.3em;
    border-radius: 7px;
    background: linear-gradient(#3a3c38, #1b1c1a 48%, #0f100e 52%, #2a2c29);
    color: #f7f8f5;
  }
  b:last-child { background: linear-gradient(#ff7a45, #f4551b 48%, #f4551b 52%, #ff692f); color: #1b1c1a; }
</style>
