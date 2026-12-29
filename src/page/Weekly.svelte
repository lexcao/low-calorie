<script>
  import { loadSyncedTarget } from '../helper/targets.mjs';
  import { loadDishes, availableDishes, drawDish, dishAsMeal } from '../helper/dishes.mjs';
  import { onMount } from 'svelte';
  import AvoidPicker from '../component/AvoidPicker.svelte';
  import { mealConflicts, loadAvoid } from '../helper/avoid.mjs';
  import TopBar from '../component/TopBar.svelte';
  import Icon from '../component/Icon.svelte';
  import { CALORIE_PRESETS, TARGET_STORAGE_KEY, clampCalorieTarget, computeTotals, formatDateKey } from '../helper/planner.mjs';
  import { WEEKLY_KEY, SLOTS, createWeekly, deserializeWeekly, serializeWeekly, generateWeek, replaceMeal, toggleLock, toggleChecked, shoppingList, weeklyDayDate } from '../helper/weekly.mjs';

  import { loadLog, saveLog, checkInFromWeeklyDay } from '../helper/log.mjs';

  let dishes = [], synced = null;
  let checkFeedback = {};
  let state = createWeekly();
  let avoid = [];
  let targetInput = '1500';
  let onlyUnbought = false, message = '', copied = false;
  let showAvoid = false;
  const labels = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
  const preferences = [
    { value: 'any', label: '不限' },
    { value: 'light', label: '清淡少油' },
    { value: 'protein', label: '高蛋白' },
    { value: 'vegetarian', label: '偏素' },
  ];
  const categories = ['蔬菜', '肉蛋', '主食', '水果', '调味', '其它'];

  $: list = shoppingList(state);
  $: totals = state.days.map(d => computeTotals(Object.values(d.meals)));
  $: plannedDays = state.days.filter(d => SLOTS.every(s => d.meals[s])).length;
  $: average = plannedDays
    ? Math.round(state.days.reduce((sum, d, i) => sum + (SLOTS.every(s => d.meals[s]) ? totals[i].calories : 0), 0) / plannedDays)
    : 0;

  onMount(() => {
    try { state = deserializeWeekly(localStorage.getItem(WEEKLY_KEY), localStorage.getItem(TARGET_STORAGE_KEY) || 1500); }
    catch { state = createWeekly(); }
    dishes = loadDishes(localStorage);
    // The avoid picker is collapsed by default and only loads saved avoids when mounted,
    // so load them here to keep generation, replacement and library filtering correct.
    avoid = loadAvoid(localStorage);
    synced = loadSyncedTarget(localStorage);
    targetInput = String(state.target);
  });

  function save(next) {
    state = next;
    try { localStorage.setItem(WEEKLY_KEY, serializeWeekly(state)); }
    catch { message = '保存失败，请检查浏览器存储设置。'; }
  }

  function setTarget(value) {
    const target = clampCalorieTarget(value);
    targetInput = String(target);
    save({ ...state, target });
  }

  function generate() {
    message = '';
    checkFeedback = {};
    save(generateWeek({ ...state, startDate: formatDateKey() }, Math.random, avoid));
  }

  function checkIn(i) {
    const startDate = state.startDate || formatDateKey();
    if (!state.startDate) {
      try { localStorage.setItem(WEEKLY_KEY, serializeWeekly({ ...state, startDate })); }
      catch { checkFeedback = { ...checkFeedback, [i]: '保存失败，请检查浏览器存储设置。' }; return; }
      state = { ...state, startDate };
    }
    const date = weeklyDayDate(state, i);
    const result = checkInFromWeeklyDay(loadLog(localStorage), state.days[i], date);
    if (!saveLog(localStorage, result.log)) {
      checkFeedback = { ...checkFeedback, [i]: '保存失败，请检查浏览器存储设置。' };
      return;
    }
    const text = !result.added && result.skipped
      ? `这一天的 ${result.skipped} 项都已打卡，没有重复计入。`
      : `已打卡 ${result.added} 项${result.skipped ? `，跳过 ${result.skipped} 项已记录的` : ''}。`;
    checkFeedback = { ...checkFeedback, [i]: text };
  }

  function changeMeal(i, slot) {
    const result = replaceMeal(state, i, slot, Math.random, avoid);
    message = result.error;
    if (!result.error) save(result.state);
  }

  function chooseDish(i, slot, id) {
    const dish = availableDishes(dishes, avoid).find(d => d.id === id);
    if (!dish || state.days[i].meals[slot]?.locked) return;
    const days = state.days.map((d, index) =>
      index === i ? { ...d, meals: { ...d.meals, [slot]: dishAsMeal(dish) }, error: '' } : d
    );
    save({ ...state, days });
  }

  function quantity(item) {
    return `${item.count} 份${item.grams !== null ? ` · 共 ${item.grams}g` : ''}`;
  }

  async function copyList() {
    const text = categories.map(category => {
      const items = list.filter(item => item.category === category && (!onlyUnbought || !item.checked));
      return items.length ? `【${category}】\n${items.map(item => `${item.checked ? '✓ ' : ''}${item.name} ${quantity(item)}`).join('\n')}` : '';
    }).filter(Boolean).join('\n\n');
    try {
      if (!navigator.clipboard?.writeText) throw Error();
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (!ok) { message = '复制失败，请手动选择清单。'; return; }
    }
    copied = true;
    setTimeout(() => copied = false, 2000);
  }
  const slotIcon = { breakfast: "sunrise", lunch: "sun", dinner: "moon", snack: "apple" };
  let openMeal = "";
  let openDay = -1;
  function mealBrief(meal) {
    if (!meal) return '未安排';
    return meal.name.split(' / ')[0];
  }
  function dayBrief(day) {
    return SLOTS.map(slot => mealBrief(day.meals[slot])).join(' · ');
  }
</script>

<main class="workbench">
  <TopBar title="一周餐单" sideHref="/#/plan" sideLabel="今日搭配" />

  <div class="page-head">
    <div>
      <h2 class="page-title">一周餐单与采购清单</h2>
    </div>
  </div>

  <!-- Configuration Panel -->
  <section class="panel config-panel" aria-label="搭配设置">
    <div class="config-foot">
      <button type="button" class="btn btn-accent" on:click={generate}><Icon name={plannedDays > 0 ? 'refresh' : 'calendar-range'} size={17} />
        {plannedDays > 0 ? '重新生成未锁定餐次' : '生成一周餐单'}
      </button>
      <span class="cfg-current nums">每日上限 {state.target} kcal</span>
    </div>
    <details class="fold cfg-fold">
    <summary class="fold-sum">设置上限、口味与忌口</summary>
    <div class="config-grid">
      <div class="cfg-block">
        <div class="cfg-label">
          <strong class="with-ico"><Icon name="flame" size={16} />每日热量上限</strong>
          <a href="/#/targets"><Icon name="calculator" size={14} />热量目标计算器</a>
        </div>
        <div class="cfg-row" role="group" aria-label="每日热量上限档位">
          {#each CALORIE_PRESETS as preset}
            <button
              type="button"
              class="btn btn-sm"
              class:is-active={state.target === preset}
              aria-pressed={state.target === preset}
              on:click={() => setTarget(preset)}
            >{preset}</button>
          {/each}
          <label class="custom-cap">
            <input class="field-input nums" type="number" min="800" max="4000" bind:value={targetInput} aria-label="自定义每日热量上限" />
            <button type="button" class="btn btn-sm" on:click={() => setTarget(targetInput)}>应用</button>
          </label>
        </div>
        {#if synced !== null && state.target === synced}
          <p class="cfg-note">当前预算已同步自热量目标计算器</p>
        {/if}
      </div>

      <div class="cfg-block">
        <div class="cfg-label"><strong class="with-ico"><Icon name="salad" size={16} />口味偏好</strong></div>
        <div class="seg-tabs" role="group" aria-label="口味偏好">
          {#each preferences as pref}
            <button
              type="button"
              class="seg-tab"
              class:is-active={state.preference === pref.value}
              aria-pressed={state.preference === pref.value}
              on:click={() => save({ ...state, preference: pref.value })}
            >{pref.label}</button>
          {/each}
        </div>
        <p class="cfg-note">清淡少油优先煮/烤；高蛋白优先鸡胸/牛排/鱼虾；偏素仅用蛋与植物组合。</p>
      </div>
    </div>

    <div class="config-foot cfg-links">
      <button type="button" class="btn btn-ghost btn-sm" on:click={() => showAvoid = !showAvoid}><Icon name="ban" size={15} />
        忌口设置{avoid.length ? `（已选 ${avoid.length} 项）` : ''}
      </button>
      <a class="cfg-link" href="/#/library"><Icon name="book" size={15} />管理菜品库（{availableDishes(dishes, avoid).length} 道可用）</a>
    </div>

    {#if showAvoid}
      <div class="avoid-box">
        <AvoidPicker bind:avoid />
      </div>
    {/if}

    </details>
    {#if message}
      <p class="banner banner-warn" role="alert" style="margin-top: 0.85rem;">{message}</p>
    {/if}
  </section>

  <!-- 7-Day Ledger Grid -->
  {#if state.days.some(d => SLOTS.some(sl => d.meals[sl]))}
  <div class="week-grid">
    {#each state.days as day, i}
      <section class="day-card" class:is-open={openDay === i} aria-label={`第 ${i + 1} 天`}>
        <button type="button" class="day-summary" aria-expanded={openDay === i} on:click={() => { openDay = openDay === i ? -1 : i; openMeal = ''; }}>
          <span class="day-index">第 {i + 1} 天</span>
          <span class="day-brief">{dayBrief(day)}</span>
          <span class="day-cap nums" class:is-over={totals[i].calories > state.target}>{totals[i].calories}</span>
        </button>

        {#if day.error}<p class="day-err" role="alert">{day.error}</p>{/if}
        {#if totals[i].calories > state.target}<p class="day-err" role="alert">当日超过热量上限，建议换餐或调高上限。</p>{/if}

        {#if openDay === i}
        <div class="day-meals">
          {#each SLOTS as slot}
            <div class="meal-row">
              {#if day.meals[slot] || availableDishes(dishes, avoid).length > 0}
                <button type="button" class="meal-top meal-trigger"
                  aria-expanded={openMeal === (i + '-' + slot)}
                  aria-label={(openMeal === (i + '-' + slot) ? '收起' : '调整') + '第 ' + (i + 1) + ' 天' + labels[slot]}
                  on:click={() => openMeal = openMeal === (i + '-' + slot) ? '' : (i + '-' + slot)}>
                <span class="slip-label with-ico"><Icon name={slotIcon[slot]} size={15} />{labels[slot]}</span>
                {#if day.meals[slot]}
                  <span class="meal-name">
                    <strong>{#each day.meals[slot].name.split(' / ') as part, k}{#if k}<wbr /> / {/if}{part}{/each}</strong>
                    {#if day.meals[slot].locked}<span class="lock-tag">锁定</span>{/if}
                    {#if mealConflicts(day.meals[slot], avoid).length}<span class="conflict-tag">含忌口</span>{/if}
                  </span>
                  <span class="nums meal-kcal">{day.meals[slot].calories} kcal</span>
                {:else}
                  <span class="meal-empty">暂未安排</span>
                {/if}
                </button>
              {:else}
                <div class="meal-top">
                <span class="slip-label with-ico"><Icon name={slotIcon[slot]} size={15} />{labels[slot]}</span>
                {#if day.meals[slot]}
                  <span class="meal-name">
                    <strong>{#each day.meals[slot].name.split(' / ') as part, k}{#if k}<wbr /> / {/if}{part}{/each}</strong>
                    {#if day.meals[slot].locked}<span class="lock-tag">锁定</span>{/if}
                    {#if mealConflicts(day.meals[slot], avoid).length}<span class="conflict-tag">含忌口</span>{/if}
                  </span>
                  <span class="nums meal-kcal">{day.meals[slot].calories} kcal</span>
                {:else}
                  <span class="meal-empty">暂未安排</span>
                {/if}
                </div>
              {/if}
              {#if openMeal === (i + '-' + slot)}
                <div class="meal-tools">
                  {#if day.meals[slot]}
                    <button
                      type="button"
                      class="mini-btn"
                      class:is-locked={day.meals[slot].locked}
                      aria-pressed={!!day.meals[slot].locked}
                      aria-label={labels[slot] + (day.meals[slot].locked ? '，已锁定' : '，未锁定')}
                      on:click={() => save(toggleLock(state, i, slot))}
                    ><Icon name={day.meals[slot].locked ? 'lock' : 'unlock'} size={13} />{day.meals[slot].locked ? '解锁' : '锁定'}</button>
                    <button type="button" class="mini-btn" disabled={day.meals[slot].locked} on:click={() => changeMeal(i, slot)}><Icon name="refresh" size={13} />换一餐</button>
                  {/if}
                  {#if availableDishes(dishes, avoid).length > 0}
                    <select
                      class="dish-select"
                      aria-label={'第 ' + (i + 1) + ' 天' + labels[slot] + '从菜品库选'}
                      value=""
                      disabled={!!day.meals[slot]?.locked}
                      on:change={(e) => chooseDish(i, slot, e.currentTarget.value)}
                    >
                      <option value="">换菜品库…</option>
                      {#each availableDishes(dishes, avoid) as dish}
                        <option value={dish.id}>{dish.name} · {dish.calories} kcal</option>
                      {/each}
                    </select>
                  {/if}
                </div>
              {/if}
            </div>
          {/each}
          {#if SLOTS.some(slot => day.meals[slot])}
            <button type="button" class="check-in" on:click={() => checkIn(i)}>记入 {weeklyDayDate(state, i).slice(5).replace('-', '/')} 的饮食打卡</button>
            <p class="check-feedback" aria-live="polite">{checkFeedback[i] || ''}{#if checkFeedback[i] && !checkFeedback[i].startsWith('保存失败')} <a class="check-link" href={'/#/log?date=' + weeklyDayDate(state, i)}>查看这一天的打卡</a>{/if}</p>
          {/if}
        </div>
        {/if}

      </section>
    {/each}
  </div>

  {/if}

  <!-- Shopping List -->
  <details class="fold shop-fold">
  <summary class="fold-sum nums"><Icon name="cart" size={15} />采购清单{list.length ? ` · ${list.length} 项` : ''}</summary>
  <section class="panel shop-panel" aria-label="一周采购清单">
    <div class="panel-head">
      <div>
        <h3 class="sr-only">采购清单</h3>
      </div>
      <div class="shop-ctrl">
        <label class="filter-chk">
          <input type="checkbox" bind:checked={onlyUnbought} />
          <span>只看未买</span>
        </label>
        <button type="button" class="btn btn-ghost btn-sm" disabled={!list.length} on:click={() => save({ ...state, checked: {} })}>清空勾选</button>
        <button type="button" class="btn btn-ink btn-sm" disabled={!list.length} on:click={copyList}><Icon name={copied ? 'check' : 'copy'} size={15} />{copied ? '已复制' : '一键复制'}</button>
      </div>
    </div>

    {#if !list.length}
      <p class="empty-shop">生成餐单后，这里会自动汇总一周采购清单。</p>
    {:else}
      <div class="shop-cats">
        {#each categories as category}
          {#if list.filter(item => item.category === category && (!onlyUnbought || !item.checked)).length}
            <div class="shop-cat">
              <h4>{category}</h4>
              <div class="shop-items">
                {#each list.filter(item => item.category === category && (!onlyUnbought || !item.checked)) as item}
                  <label class="shop-item" class:is-bought={item.checked}>
                    <input type="checkbox" checked={item.checked} on:change={() => save(toggleChecked(state, item.name))} />
                    <span>
                      <strong>{item.name}</strong>
                      <small class="nums">{quantity(item)}</small>
                    </span>
                  </label>
                {/each}
              </div>
            </div>
          {/if}
        {/each}
      </div>
    {/if}
  </section>
  </details>
</main>

<style>
  .check-in, .check-link { margin-left: 0.5rem; border: 0; background: transparent; padding: 0; color: var(--ink-muted); font: inherit; font-size: 0.82rem; cursor: pointer; }
  .check-in { margin-top: 0.5rem; }
  .check-feedback { margin: 0.3rem 0 0; color: var(--ink-muted); font-size: 0.82rem; }
  .check-feedback:empty { margin: 0; }

  .head-stats {
    display: flex;
    gap: 1rem;
    font-size: 0.88rem;
    color: var(--ink-soft);
  }
  .head-stats strong { color: var(--ink); }

  .config-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1rem 1.5rem;
  }

  @media (min-width: 820px) {
    .config-grid { grid-template-columns: 1.15fr 1fr; }
  }

  .cfg-label {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.86rem;
    margin-bottom: 0.45rem;
  }
  .cfg-label a { font-size: 0.8rem; color: var(--accent-ink); font-weight: 700; text-decoration: none; }
  .cfg-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
  .custom-cap { display: inline-flex; align-items: center; gap: 0.3rem; }
  .custom-cap .field-input { width: 5.5rem; min-height: 2rem; padding: 0.2rem 0.45rem; font-size: 0.82rem; }
  .cfg-note { margin: 0.45rem 0 0; font-size: 0.78rem; color: var(--ink-muted); }

  .config-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
    margin-top: 1rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--line);
  }
  .cfg-link { margin-left: auto; font-size: 0.82rem; font-weight: 700; color: var(--accent-ink); text-decoration: none; }
  .avoid-box { margin-top: 0.9rem; padding-top: 0.9rem; border-top: 1px dashed var(--line); }

  .week-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.9rem;
    margin-top: 1.25rem;
  }

  @media (min-width: 760px) {
    .week-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (min-width: 1040px) {
    .week-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }

  .day-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .day-head h3 { margin: 0; font-size: 0.96rem; font-weight: 700; }
  .day-cap { font-size: 0.82rem; font-weight: 700; color: var(--accent-ink); }
  .day-cap.is-over { color: var(--stamp); }

  .day-bar { height: 3px; background: var(--track); border-radius: 2px; overflow: hidden; margin: 0.45rem 0 0.75rem; }
  .day-bar span { display: block; height: 100%; background: var(--accent); }
  .day-bar span.is-over { background: var(--stamp); }

  .day-err { margin: 0 0 0.55rem; font-size: 0.78rem; color: var(--stamp); font-weight: 700; }

  .meal-row { padding: 0.5rem 0; border-top: 1px solid var(--line); }
  .meal-row:first-child { border-top: 0; padding-top: 0; }
  .meal-top { display: flex; align-items: baseline; gap: 0.5rem; }
  .meal-trigger { width: 100%; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .meal-trigger:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
  .meal-top .slip-label { flex: none; }
  .meal-name { flex: 1; min-width: 0; font-size: 0.88rem; line-height: 1.35; overflow-wrap: break-word; word-break: keep-all; }
  .meal-empty { font-size: 0.82rem; color: var(--ink-muted); }
  .lock-tag { font-size: 0.7rem; padding: 0.05rem 0.35rem; background: var(--accent-tint); color: var(--accent-ink); border-radius: 2px; margin-left: 0.25rem; }
  .conflict-tag { font-size: 0.7rem; padding: 0.05rem 0.35rem; background: var(--stamp-tint); color: var(--stamp); border-radius: 2px; margin-left: 0.25rem; }

  .meal-kcal { margin-left: auto; flex: none; white-space: nowrap; font-size: 0.76rem; color: var(--ink-muted); }
  .mini-btn {
    padding: 0.12rem 0.45rem;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: var(--paper);
    color: var(--ink-soft);
    font: inherit;
    font-size: 0.74rem;
    cursor: pointer;
  }
  .mini-btn:hover:not(:disabled) { border-color: var(--ink); color: var(--ink); }
  .mini-btn.is-locked { border-color: var(--accent); color: var(--accent-ink); background: var(--accent-tint); font-weight: 700; }
  .mini-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .dish-select {
    font: inherit;
    font-size: 0.74rem;
    padding: 0.12rem 0.35rem;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: var(--surface);
    color: var(--ink-soft);
    max-width: 100%;
  }

  .day-macros {
    margin: 0.65rem 0 0;
    padding-top: 0.5rem;
    border-top: 1px dashed var(--line);
    font-size: 0.74rem;
    color: var(--ink-muted);
  }

  .shop-panel { margin-top: 1.25rem; }
  .shop-sub { font-size: 0.8rem; color: var(--ink-muted); }
  .shop-ctrl { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
  .filter-chk { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.82rem; color: var(--ink-soft); cursor: pointer; }
  .filter-chk input, .shop-item input { accent-color: var(--accent); }
  .empty-shop { margin: 0; font-size: 0.86rem; color: var(--ink-soft); }

  .shop-cats {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1rem 1.5rem;
  }
  @media (min-width: 760px) {
    .shop-cats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .shop-cat h4 {
    margin: 0 0 0.45rem;
    padding-bottom: 0.3rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.86rem;
    color: var(--ink-soft);
  }
  .shop-items { display: flex; flex-direction: column; gap: 0.25rem; }
  .shop-item {
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
    padding: 0.25rem 0;
    font-size: 0.86rem;
    cursor: pointer;
  }
  .shop-item small { margin-left: 0.4rem; color: var(--ink-muted); font-size: 0.78rem; }
  .shop-item.is-bought span { text-decoration: line-through; opacity: 0.5; }


  .mini-btn, .dish-select { min-height: 32px; border: 0; background: transparent; }
  .dish-select { appearance: none; -webkit-appearance: none; padding: 0.12rem 0; cursor: pointer; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 5px; }
  .dish-select:hover:not(:disabled) { color: var(--ink); text-decoration-color: currentColor; }
  .dish-select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .mini-btn:hover:not(:disabled) { color: var(--ink); }
  .mini-btn.is-locked { color: var(--accent-ink); background: transparent; font-weight: 700; }
  .meal-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.9rem; padding: 0.1rem 0 0.2rem 3.1rem; }
  .fold > summary { list-style: none; cursor: pointer; display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.5rem; color: var(--ink-muted); font-size: 0.9rem; }
  .fold > summary::-webkit-details-marker { display: none; }
  .fold > summary::after { content: "＋"; font-size: 0.78rem; }
  .fold[open] > summary::after { content: "－"; }
  .fold > summary:hover { color: var(--ink); }
  .fold[open] > :not(summary) { animation: fold-in 180ms var(--ease); }
  @keyframes fold-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .fold[open] > :not(summary) { animation: none; } }
  .config-panel .config-foot { margin-top: 0 !important; }
  .cfg-current { color: var(--ink-muted); font-size: 0.88rem; }
  .cfg-fold { display: block; margin-top: 0.4rem; }
  .cfg-fold .config-grid { margin-top: 0.8rem; }
  .cfg-links { margin-top: 1.2rem !important; }
  .shop-fold { display: block; margin-top: 2.4rem; }
  .week-grid { margin-top: 1.6rem; }

  .week-grid { display: flex; flex-direction: column; gap: 0; margin-top: 1.4rem; }
  .day-card { padding: 0; }
  .day-summary {
    width: 100%;
    display: grid;
    grid-template-columns: 4.2rem minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 0.7rem;
    padding: 0.85rem 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .day-summary:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
  .day-index { font-weight: 700; font-size: 0.95rem; }
  .day-brief { min-width: 0; color: var(--ink-soft); font-size: 0.9rem; line-height: 1.4; }
  .day-card.is-open .day-brief { color: var(--ink); }
  .day-card.is-open .day-meals { padding: 0.15rem 0 0.9rem; }
  @media (min-width: 760px) {
    .week-grid { grid-template-columns: 1fr; }
  }
  @media (min-width: 1040px) {
    .week-grid { grid-template-columns: 1fr; }
  }
</style>
