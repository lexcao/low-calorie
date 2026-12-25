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
  <p class="avoid-hint">抽签、一周餐单与菜品库会自动避开已选食材。</p>
  <div class="avoid-groups">
    {#each AVOID_GROUPS as group}
      <fieldset>
        <legend>{group.label}</legend>
        <div class="choices">
          {#each group.items as name}
            <label class="choice-chip" class:is-checked={avoid.includes(name)}>
              <input
                type="checkbox"
                checked={avoid.includes(name)}
                aria-label={`忌口${name}`}
                on:change={() => toggle(name)}
              />
              <span>{name}</span>
            </label>
          {/each}
        </div>
      </fieldset>
    {/each}
  </div>
  {#if error}<p class="avoid-err" role="alert">{error}</p>{/if}
</div>

<style>
  .avoid-picker { min-width: 0; }
  .avoid-hint { color: var(--ink-soft); font-size: 0.84rem; margin: 0 0 0.75rem; }
  .avoid-groups { display: flex; flex-direction: column; gap: 0.65rem; }
  fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
  legend { font-size: 0.78rem; font-weight: 700; color: var(--ink-muted); margin-bottom: 0.35rem; }
  .choices { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  .choice-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.25rem 0.55rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    font-size: 0.82rem;
    color: var(--ink-soft);
    cursor: pointer;
    user-select: none;
    transition: border-color 0.14s var(--ease), background-color 0.14s var(--ease), color 0.14s var(--ease);
  }
  .choice-chip:hover { border-color: var(--ink); color: var(--ink); }
  .choice-chip.is-checked {
    border-color: var(--stamp);
    background: var(--stamp-tint);
    color: var(--stamp);
    font-weight: 700;
  }
  .choice-chip input {
    margin: 0;
    accent-color: var(--stamp);
  }
  .avoid-err { color: var(--stamp); font-size: 0.82rem; margin: 0.5rem 0 0; overflow-wrap: anywhere; }
</style>
