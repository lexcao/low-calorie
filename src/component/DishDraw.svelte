<script>
  import Icon from "./Icon.svelte";
  import { drawDish, loadDishes, dishConflicts } from '../helper/dishes.mjs';
  import { loadAvoid } from '../helper/avoid.mjs';
  import { MEAL_SLOTS, loadPlanFromStorage, addEntryToPlan, savePlanToStorage } from '../helper/planner.mjs';
  let dish = null, error = '', slot = 'lunch', message = '';
  function draw() {
    const result = drawDish(loadDishes(localStorage), loadAvoid(localStorage));
    dish = result.dish;
    error = result.error;
    message = '';
  }
  function add() {
    if (!dish || dishConflicts(dish, loadAvoid(localStorage)).length) {
      error = '这道菜含当前忌口，请重新抽取。';
      return;
    }
    message = savePlanToStorage(localStorage, addEntryToPlan(loadPlanFromStorage(localStorage), dish, slot))
      ? '已加入今日搭配。'
      : '保存失败，请检查浏览器存储设置。';
  }
</script>

<section class="dish-draw" aria-label="从我的菜品库抽签">
  <div class="dd-actions">
    <button class="btn btn-ghost btn-sm" type="button" on:click={draw}><Icon name={dish ? 'refresh' : 'shuffle'} size={15} />{dish ? '再抽一道' : '从我的菜品库抽一道'}</button>
    <a class="dd-link" href="/#/library">管理菜品库</a>
  </div>
  <div aria-live="polite">
    {#if error}
      <p class="dd-err" role="alert">{error} <a href="/#/library">前往菜品库</a></p>
    {/if}
    {#if dish}
      <div class="dd-result">
        <div class="dd-title">
          <strong>{dish.name}</strong>
          <span class="nums dd-kcal">{dish.calories} kcal</span>
        </div>
        <p class="dd-macros nums">蛋白 {dish.protein}g · 碳水 {dish.carbs}g · 脂肪 {dish.fat}g</p>
        <div class="dd-add">
          <label class="dd-slot">
            <span>加入</span>
            <select class="field-select" bind:value={slot}>
              {#each MEAL_SLOTS as s}<option value={s.id}>{s.label}</option>{/each}
            </select>
          </label>
          <button class="btn btn-ink btn-sm" type="button" on:click={add}>加入今日搭配</button>
        </div>
        {#if message}<p class="dd-ok">{message}</p>{/if}
      </div>
    {/if}
  </div>
</section>

<style>
  .dish-draw { text-align: left; }
  .dd-actions { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
  .dd-link { font-size: 0.85rem; color: var(--ink-soft); text-decoration: underline; text-underline-offset: 4px; white-space: nowrap; }
  .dd-err { margin: 0.65rem 0 0; font-size: 0.84rem; color: var(--stamp); }
  .dd-err a { color: var(--ink); }
  .dd-result { margin-top: 0.85rem; padding-top: 0.75rem; border-top: 1px solid var(--line); }
  .dd-title { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
  .dd-kcal { font-weight: 700; font-size: 0.9rem; }
  .dd-macros { margin: 0.25rem 0 0; font-size: 0.82rem; color: var(--ink-soft); }
  .dd-add { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; margin-top: 0.65rem; }
  .dd-slot { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.82rem; color: var(--ink-soft); }
  .dd-slot .field-select { width: auto; min-height: 2rem; padding: 0.2rem 0.5rem; font-size: 0.82rem; }
  .dd-ok { margin: 0.45rem 0 0; font-size: 0.82rem; color: var(--accent-ink); }
</style>
