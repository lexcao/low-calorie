<script>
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

<section class="panel panel-tight dish-draw" aria-label="从我的菜品库抽签">
  <div class="dd-head">
    <div>
      <h2>我的菜品库抽签</h2>
      <p class="dd-sub">从收藏的常吃菜里抽一道，直接写入今日搭配。</p>
    </div>
    <a class="dd-link" href="/#/library">管理菜品库 →</a>
  </div>
  <div class="dd-actions">
    <button class="btn btn-ink btn-sm" type="button" on:click={draw}>从我的菜品库抽一道</button>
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
        <p class="dd-ing">主要食材：{dish.ingredients.join('、') || '未填写'}</p>
        <div class="dd-add">
          <label class="dd-slot">
            <span>餐次</span>
            <select class="field-select" bind:value={slot}>
              {#each MEAL_SLOTS as s}<option value={s.id}>{s.label}</option>{/each}
            </select>
          </label>
          <button class="btn btn-accent btn-sm" type="button" on:click={add}>加入今日搭配</button>
        </div>
        {#if message}<p class="dd-ok">{message}</p>{/if}
      </div>
    {/if}
  </div>
</section>

<style>
  .dish-draw { text-align: left; }
  .dd-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }
  .dd-head h2 { margin: 0; font-size: 0.98rem; font-weight: 700; }
  .dd-sub { margin: 0.2rem 0 0; font-size: 0.82rem; color: var(--ink-soft); }
  .dd-link { font-size: 0.82rem; font-weight: 700; color: var(--accent-ink); text-decoration: none; white-space: nowrap; }
  .dd-link:hover { text-decoration: underline; }
  .dd-actions { margin-top: 0.75rem; }
  .dd-err { margin: 0.65rem 0 0; font-size: 0.84rem; color: var(--stamp); }
  .dd-err a { color: var(--ink); font-weight: 700; }
  .dd-result {
    margin-top: 0.85rem;
    padding-top: 0.75rem;
    border-top: 1px dashed var(--line);
  }
  .dd-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .dd-kcal { font-weight: 700; color: var(--accent-ink); font-size: 0.9rem; }
  .dd-macros, .dd-ing { margin: 0.25rem 0 0; font-size: 0.82rem; color: var(--ink-soft); }
  .dd-add {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-top: 0.65rem;
  }
  .dd-slot {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.82rem;
    color: var(--ink-soft);
  }
  .dd-slot .field-select {
    width: auto;
    min-height: 2rem;
    padding: 0.2rem 0.5rem;
    font-size: 0.82rem;
  }
  .dd-ok { margin: 0.45rem 0 0; font-size: 0.82rem; font-weight: 700; color: var(--accent-ink); }
</style>
