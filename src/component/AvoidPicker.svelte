<script>
  import { onMount } from 'svelte';
  import { AVOID_KEY, AVOID_GROUPS, loadAvoid, saveAvoid } from '../helper/avoid.mjs';
  export let avoid = [];
  let error = '';
  onMount(() => {
    avoid = loadAvoid(localStorage);
    const sync = event => { if (event.key === AVOID_KEY) avoid = loadAvoid(localStorage); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  });
  function toggle(name) {
    avoid = avoid.includes(name) ? avoid.filter(x => x !== name) : [...avoid, name];
    error = saveAvoid(localStorage, avoid) ? '' : '忌口保存失败，请检查浏览器存储设置。';
  }
</script>
<div class="avoid-picker">
  <p class="hint">抽一餐、抽一天、抽一周和一周餐单会避开这些食材。自定义菜品库中含这些食材的菜也不会被加入或抽中。</p>
  {#each AVOID_GROUPS as group}
    <fieldset><legend>{group.label}</legend><div class="choices">{#each group.items as name}<label><input type="checkbox" checked={avoid.includes(name)} aria-label={`忌口${name}`} on:change={() => toggle(name)} /> {name}</label>{/each}</div></fieldset>
  {/each}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</div>
<style>
  .avoid-picker{min-width:0}.hint{color:var(--ink-soft);font-size:.82rem;line-height:1.6;margin:.4rem 0}fieldset{border:0;padding:0;margin:.7rem 0;min-width:0}legend{font-size:.8rem;font-weight:700;color:var(--ink-soft);margin-bottom:.3rem}.choices{display:flex;flex-wrap:wrap;gap:.35rem .8rem}label{font-size:.84rem;display:inline-flex;align-items:center;gap:.2rem}input{accent-color:var(--green)}.error{color:var(--warn);font-size:.8rem;overflow-wrap:anywhere}
</style>
