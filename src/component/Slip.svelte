<script>
  import Icon from "./Icon.svelte";
  const slotIcon = { "早餐": "sunrise", "午餐": "sun", "晚餐": "moon", "加餐": "apple" };
  export let i = 0;
  export let day = "";
  export let today = false;
  export let lines = [];
</script>

<article class="slip" class:is-today-slip={today} style="--i:{i}">
  {#if day}
    <p class="slip-day" class:is-today={today}>
      <span>{day}</span>
      {#if today}<span class="slip-today-tag">今日</span>{/if}
    </p>
  {/if}
  {#each lines as line}
    <p class="slip-row">
      <span class="slip-label with-ico">{#if slotIcon[line.label]}<Icon name={slotIcon[line.label]} size={15} />{/if}{line.label}</span>
      <span class="slip-food">{line.text}</span>
    </p>
  {/each}
</article>
