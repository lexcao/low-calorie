<script>
  import { loadSyncedTarget } from "../helper/targets.mjs";
  import { loadDishes, dishConflicts, drawDish, availableDishes } from "../helper/dishes.mjs";
  import { loadAvoid } from "../helper/avoid.mjs";
  import AvoidPicker from "../component/AvoidPicker.svelte";
  import {onMount} from "svelte";
  import TopBar from "../component/TopBar.svelte";
  import {
    CALORIE_PRESETS,
    FOOD_CATEGORIES,
    FOOD_LIBRARY,
    MEAL_SLOTS,
    addEntryToPlan,
    clearPlanEntries,
    computeBudgetStatus,
    computeTotals,
    createEmptyPlan,
    formatDateKey,
    generateDailySummary,
    loadPlanFromStorage,
    removeEntryFromPlan,
    savePlanToStorage,
    setCalorieTarget,
    updateEntryServings,
    validateCustomFood,
  } from "../helper/planner.mjs";

  const today = new Date();
  const dateKey = formatDateKey(today);
  const dateLabel = today.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  let dishes = [], avoid = [], synced = null;
  let plan = createEmptyPlan(dateKey);
  let hydrated = false;

  let activeSlot = "breakfast";
  let activeCategory = "sancan";
  let searchQuery = "";
  let justAddedId = "";
  let justAddedTimer = null;

  let customTargetInput = String(plan.calorieTarget);
  let showCustomForm = false;
  let customName = "";
  let customSlot = "lunch";
  let customPortion = "";
  let customCalories = "";
  let customProtein = "";
  let customCarbs = "";
  let customFat = "";
  let customError = "";

  let confirmClear = false;
  let confirmClearTimer = null;

  let showSummary = false;
  let copied = false;
  let copiedTimer = null;

  onMount(() => {
    synced = loadSyncedTarget(window.localStorage);
    dishes = loadDishes(window.localStorage); avoid = loadAvoid(window.localStorage);
    plan = loadPlanFromStorage(window.localStorage, dateKey);
    customTargetInput = String(plan.calorieTarget);
    hydrated = true;

    const onKeydown = (e) => {
      if (e.key === "Escape" && showSummary) {
        showSummary = false;
      }
    };
    window.addEventListener("keydown", onKeydown);
    return () => {
      window.removeEventListener("keydown", onKeydown);
      if (justAddedTimer) clearTimeout(justAddedTimer);
      if (confirmClearTimer) clearTimeout(confirmClearTimer);
      if (copiedTimer) clearTimeout(copiedTimer);
    };
  });

  function persist(nextPlan) {
    plan = nextPlan;
    if (hydrated && typeof window !== "undefined") {
      savePlanToStorage(window.localStorage, nextPlan);
    }
  }

  function handleSelectPreset(kcal) {
    customTargetInput = String(kcal);
    persist(setCalorieTarget(plan, kcal));
  }

  function handleApplyCustomTarget() {
    const val = Number(customTargetInput);
    if (!Number.isFinite(val)) {
      customTargetInput = String(plan.calorieTarget);
      return;
    }
    const next = setCalorieTarget(plan, val);
    customTargetInput = String(next.calorieTarget);
    persist(next);
  }

  function handleQuickAdd(food) {
    if (food.source === "dish" && dishConflicts(food, avoid).length) return;
    persist(addEntryToPlan(plan, food, activeSlot));
    justAddedId = food.id;
    if (justAddedTimer) clearTimeout(justAddedTimer);
    justAddedTimer = setTimeout(() => {
      justAddedId = "";
    }, 900);
  }

  function handleStepServing(entryId, delta) {
    persist(updateEntryServings(plan, entryId, delta));
  }

  function handleRemoveEntry(entryId) {
    persist(removeEntryFromPlan(plan, entryId));
  }

  function handleClearToday() {
    if (!confirmClear) {
      confirmClear = true;
      if (confirmClearTimer) clearTimeout(confirmClearTimer);
      confirmClearTimer = setTimeout(() => {
        confirmClear = false;
      }, 4000);
      return;
    }
    confirmClear = false;
    persist(clearPlanEntries(plan));
  }

  function toggleCustomForm() {
    showCustomForm = !showCustomForm;
    customSlot = activeSlot;
    customError = "";
  }

  function handleCustomSubmit() {
    const result = validateCustomFood({
      name: customName,
      slot: customSlot,
      portion: customPortion,
      calories: customCalories,
      protein: customProtein,
      carbs: customCarbs,
      fat: customFat,
    });
    if (!result.ok) {
      customError = result.error;
      return;
    }
    persist(addEntryToPlan(plan, result.item, result.item.slot));
    activeSlot = result.item.slot;
    customName = "";
    customPortion = "";
    customCalories = "";
    customProtein = "";
    customCarbs = "";
    customFat = "";
    customError = "";
    showCustomForm = false;
  }

  async function handleCopySummary() {
    const text = summaryText;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error("no clipboard api");
      }
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    copied = true;
    if (copiedTimer) clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      copied = false;
    }, 2200);
  }

  $: budget = computeBudgetStatus(plan.entries, plan.calorieTarget);
  $: activeSlotLabel = (MEAL_SLOTS.find((s) => s.id === activeSlot) || MEAL_SLOTS[0]).label;
  $: filteredFoods = (activeCategory === "mine" ? dishes : FOOD_LIBRARY).filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return item.name.toLowerCase().includes(q) || item.portion.toLowerCase().includes(q);
    }
    return activeCategory === "mine" || item.category === activeCategory;
  });
  $: slotGroups = MEAL_SLOTS.map((slot) => {
    const items = plan.entries.filter((e) => e.slot === slot.id);
    return {
      ...slot,
      items,
      totals: computeTotals(items),
    };
  });
  $: summaryText = generateDailySummary(plan, dateLabel);
</script>

<div class="stage stage-plan">
  <TopBar title="今日搭配" sideHref="/#/day" sideLabel="抽一天"/>
  <p class="plan-date">{dateLabel} · 自动保存于本机　<a href="/#/weekly">一周餐单 →</a>　<a href="/#/log">饮食打卡 →</a></p>

  <!-- 1. 热量与三大营养素预算进度卡片 -->
  <section class="card budget-card" aria-label="今日热量与营养预算">
    <div class="budget-top">
      <div class="budget-hero">
        <span class="eyebrow">今日热量预算</span>
        <p class="hero-status" class:is-over={budget.calories.isOver}>
          {#if budget.calories.isOver}
            超出 <strong class="nums">{budget.calories.overBy}</strong> <span class="unit">kcal</span>
          {:else}
            剩余 <strong class="nums">{budget.calories.remaining}</strong> <span class="unit">kcal</span>
          {/if}
        </p>
      </div>
      <div class="budget-meta">
        <span class="meta-ratio nums">{budget.calories.consumed} / {budget.calories.target} kcal</span>
        <span class="meta-pct nums" class:is-over={budget.calories.isOver}>{budget.calories.rawPercent}%</span>
      </div>
    </div>

    <div
      class="progress-track progress-main"
      role="progressbar"
      aria-label="今日热量摄入进度"
      aria-valuenow={budget.calories.consumed}
      aria-valuemin="0"
      aria-valuemax={budget.calories.target}
    >
      <div
        class="progress-fill"
        class:is-over={budget.calories.isOver}
        style="width: {budget.calories.barPercent}%"
      ></div>
    </div>

    <div class="macro-grid">
      <div class="macro-item">
        <div class="macro-head">
          <span class="macro-name">蛋白质</span>
          <span class="macro-val nums" class:is-over={budget.protein.isOver}>
            {budget.protein.consumed} / {budget.protein.target}g
          </span>
        </div>
        <div class="progress-track">
          <div
            class="progress-fill fill-protein"
            class:is-over={budget.protein.isOver}
            style="width: {budget.protein.barPercent}%"
          ></div>
        </div>
        <span class="macro-sub nums" class:is-over={budget.protein.isOver}>
          {budget.protein.isOver ? `超 ${budget.protein.overBy}g` : `余 ${budget.protein.remaining}g`}
        </span>
      </div>

      <div class="macro-item">
        <div class="macro-head">
          <span class="macro-name">碳水</span>
          <span class="macro-val nums" class:is-over={budget.carbs.isOver}>
            {budget.carbs.consumed} / {budget.carbs.target}g
          </span>
        </div>
        <div class="progress-track">
          <div
            class="progress-fill fill-carbs"
            class:is-over={budget.carbs.isOver}
            style="width: {budget.carbs.barPercent}%"
          ></div>
        </div>
        <span class="macro-sub nums" class:is-over={budget.carbs.isOver}>
          {budget.carbs.isOver ? `超 ${budget.carbs.overBy}g` : `余 ${budget.carbs.remaining}g`}
        </span>
      </div>

      <div class="macro-item">
        <div class="macro-head">
          <span class="macro-name">脂肪</span>
          <span class="macro-val nums" class:is-over={budget.fat.isOver}>
            {budget.fat.consumed} / {budget.fat.target}g
          </span>
        </div>
        <div class="progress-track">
          <div
            class="progress-fill fill-fat"
            class:is-over={budget.fat.isOver}
            style="width: {budget.fat.barPercent}%"
          ></div>
        </div>
        <span class="macro-sub nums" class:is-over={budget.fat.isOver}>
          {budget.fat.isOver ? `超 ${budget.fat.overBy}g` : `余 ${budget.fat.remaining}g`}
        </span>
      </div>
    </div>

    <div class="target-bar">
      <span class="target-label">每日目标</span>
      <div class="preset-group" role="group" aria-label="热量目标档位">
        {#each CALORIE_PRESETS as preset}
          <button
            type="button"
            class="chip nums"
            class:active={plan.calorieTarget === preset}
            on:click={() => handleSelectPreset(preset)}
          >{preset}</button>
        {/each}
      </div>
      <form class="target-custom" on:submit|preventDefault={handleApplyCustomTarget}>
        <label class="sr-only" for="custom-target-input">自定义每日热量目标</label>
        <input
          id="custom-target-input"
          class="target-input nums"
          type="number"
          min="800"
          max="4000"
          step="50"
          bind:value={customTargetInput}
          on:blur={handleApplyCustomTarget}
          aria-label="自定义热量目标"
        />
        <span class="target-unit">kcal</span>
      </form>
      <p class="target-source">{#if synced !== null && plan.calorieTarget === synced}预算来自热量目标计算器 · {/if}<a href="/#/targets">热量目标计算器 →</a></p>
    </div>
  </section>

  <!-- 2. 快速添加区（三餐签食材 / 常见外食 / 家常菜 + 自定义） -->
  <section class="card picker-card" aria-label="快速加入食物">
    <div class="picker-top">
      <div class="slot-tabs" role="tablist" aria-label="选择餐次">
        {#each slotGroups as group}
          <button
            type="button"
            role="tab"
            aria-selected={activeSlot === group.id}
            class="slot-tab"
            class:active={activeSlot === group.id}
            on:click={() => { activeSlot = group.id }}
          >
            <span>{group.label}</span>
            {#if group.items.length > 0}
              <span class="tab-count nums">{group.items.length}</span>
            {/if}
          </button>
        {/each}
      </div>
      <button
        type="button"
        class="custom-toggle"
        class:open={showCustomForm}
        on:click={toggleCustomForm}
      >
        {showCustomForm ? "收起自定义" : "＋ 自定义食物"}
      </button>
    </div>

    {#if showCustomForm}
      <form class="custom-form" on:submit|preventDefault={handleCustomSubmit}>
        <div class="form-row-main">
          <label class="field">
            <span>食物名称 *</span>
            <input
              type="text"
              placeholder="例如：燕麦拿铁不加糖"
              maxlength="32"
              bind:value={customName}
            />
          </label>
          <label class="field field-slot">
            <span>餐次</span>
            <select bind:value={customSlot}>
              {#each MEAL_SLOTS as slot}
                <option value={slot.id}>{slot.label}</option>
              {/each}
            </select>
          </label>
          <label class="field field-kcal">
            <span>热量 (kcal) *</span>
            <input
              type="number"
              min="1"
              max="5000"
              step="1"
              placeholder="160"
              class="nums"
              bind:value={customCalories}
            />
          </label>
        </div>
        <div class="form-row-opt">
          <label class="field">
            <span>蛋白质 (g)</span>
            <input type="number" min="0" max="500" step="0.1" placeholder="选填" class="nums" bind:value={customProtein}/>
          </label>
          <label class="field">
            <span>碳水 (g)</span>
            <input type="number" min="0" max="500" step="0.1" placeholder="选填" class="nums" bind:value={customCarbs}/>
          </label>
          <label class="field">
            <span>脂肪 (g)</span>
            <input type="number" min="0" max="500" step="0.1" placeholder="选填" class="nums" bind:value={customFat}/>
          </label>
          <label class="field">
            <span>分量备注</span>
            <input type="text" maxlength="20" placeholder="如 1杯" bind:value={customPortion}/>
          </label>
        </div>
        {#if customError}
          <p class="form-error" role="alert">{customError}</p>
        {/if}
        <div class="form-actions">
          <button type="submit" class="btn-sm btn-sm-ink">添加到{(MEAL_SLOTS.find(s => s.id === customSlot) || MEAL_SLOTS[0]).label}</button>
          <button type="button" class="btn-sm" on:click={() => { showCustomForm = false; customError = "" }}>取消</button>
        </div>
      </form>
    {/if}

    <div class="filter-bar">
      <div class="cat-tabs" role="tablist" aria-label="食物分类">
        {#each [...FOOD_CATEGORIES, { id: "mine", label: "我的菜品库" }] as cat}
          <button
            type="button"
            role="tab"
            aria-selected={!searchQuery.trim() && activeCategory === cat.id}
            class="cat-pill"
            class:active={!searchQuery.trim() && activeCategory === cat.id}
            on:click={() => { activeCategory = cat.id; searchQuery = "" }}
          >{cat.label}</button>
        {/each}
      </div>
      <div class="search-wrap">
        <label class="sr-only" for="food-search">筛选食材或菜名</label>
        <input
          id="food-search"
          type="search"
          class="search-input"
          placeholder="搜食材或外食..."
          bind:value={searchQuery}
        />
      </div>
    </div>

    <p class="picker-hint">点右侧「＋」一键加入<strong>{activeSlotLabel}</strong>（热量按常见份量估算）</p>

    {#if activeCategory === "mine" && !availableDishes(dishes, avoid).length}<p>{drawDish(dishes, avoid).error} <a href="/#/library">我的菜品库</a></p>{/if}
        {#if filteredFoods.length === 0 && !(activeCategory === "mine" && !dishes.length)}
      <p class="empty-search">没找到「{searchQuery}」，可以点右上角「＋ 自定义食物」直接记一笔。</p>
    {:else if filteredFoods.length > 0}
      <div class="food-grid">
        {#each filteredFoods as food (food.id)}
          <div class="food-item">
            <div class="food-info">
              <div class="food-title">
                <span class="food-name">{food.name}</span>{#if food.source === "dish" && dishConflicts(food, avoid).length}<span>含忌口：{dishConflicts(food, avoid).join("、")}</span>{/if}
                <span class="food-portion">{food.portion}</span>
              </div>
              <div class="food-macros nums">
                <strong>{food.calories} kcal</strong>
                <span>· 蛋 {food.protein}g · 碳 {food.carbs}g · 脂 {food.fat}g</span>
              </div>
            </div>
            <button
              type="button"
              class="add-btn"
              class:added={justAddedId === food.id}
              disabled={food.source === "dish" && dishConflicts(food, avoid).length > 0}
              aria-label={`将${food.name}加入${activeSlotLabel}`}
              on:click={() => handleQuickAdd(food)}
            >
              {justAddedId === food.id ? "✓" : "＋"}
            </button>
          </div>
        {/each}
      </div>
    {/if}
  </section>

  <!-- 3. 今日四餐明细 -->
  <section class="slots-section" aria-label="今日三餐明细">
    {#each slotGroups as group (group.id)}
      <article class="card slot-card" class:is-active={activeSlot === group.id}>
        <header class="slot-head">
          <div class="slot-title-wrap">
            <h2 class="slot-name">{group.label}</h2>
            <span class="slot-kcal nums">{group.totals.calories} kcal</span>
          </div>
          {#if group.items.length > 0}
            <span class="slot-macros nums">
              蛋 {group.totals.protein}g · 碳 {group.totals.carbs}g · 脂 {group.totals.fat}g
            </span>
          {:else}
            <button
              type="button"
              class="slot-jump"
              on:click={() => { activeSlot = group.id }}
            >选为当前餐次</button>
          {/if}
        </header>

        {#if group.items.length === 0}
          <p class="slot-empty">暂未添加，从上方食材库一键累加或自定义食物。</p>
        {:else}
          <ul class="entry-list">
            {#each group.items as entry (entry.id)}
              <li class="entry-row">
                <div class="entry-main">
                  <div class="entry-name-line">
                    <span class="entry-name">{entry.name}</span>
                    <span class="entry-portion">{entry.portion}</span>
                  </div>
                  <div class="entry-sub nums">
                    <strong>{Math.round(entry.calories * entry.servings)} kcal</strong>
                    <span>· 蛋 {(Math.round(entry.protein * entry.servings * 10) / 10)}g · 碳 {(Math.round(entry.carbs * entry.servings * 10) / 10)}g · 脂 {(Math.round(entry.fat * entry.servings * 10) / 10)}g</span>
                  </div>
                </div>
                <div class="entry-controls">
                  <div class="stepper" role="group" aria-label={`${entry.name}份数`}>
                    <button
                      type="button"
                      class="step-btn"
                      aria-label="减少0.5份"
                      on:click={() => handleStepServing(entry.id, -0.5)}
                    >−</button>
                    <span class="step-val nums">{entry.servings}份</span>
                    <button
                      type="button"
                      class="step-btn"
                      aria-label="增加0.5份"
                      on:click={() => handleStepServing(entry.id, 0.5)}
                    >＋</button>
                  </div>
                  <button
                    type="button"
                    class="remove-btn"
                    aria-label={`删除${entry.name}`}
                    on:click={() => handleRemoveEntry(entry.id)}
                  >×</button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </article>
    {/each}
  </section>

  <section class="card avoid-card"><h2>忌口</h2><AvoidPicker bind:avoid /></section>

  <!-- 4. 底部操作栏 -->
  <div class="plan-footer">
    <button
      type="button"
      class="btn btn-ink"
      on:click={() => { showSummary = true; copied = false }}
    >生成今日小结</button>
    <button
      type="button"
      class="btn btn-text clear-btn"
      class:is-confirm={confirmClear}
      disabled={plan.entries.length === 0}
      on:click={handleClearToday}
    >
      {confirmClear ? "确认清空今日记录？" : "清空今日"}
    </button>
  </div>
  <p class="plan-footnote">所有记录仅存于当前浏览器本地，不上传服务器；热量与营养素按常见分量估算，仅供日常搭配参考。</p>
</div>

<!-- 5. 今日搭配小结弹窗 -->
{#if showSummary}
  <div class="modal-backdrop" role="presentation" on:click|self={() => { showSummary = false }}>
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="summary-title">
      <div class="modal-head">
        <h2 id="summary-title">今日三餐搭配小结</h2>
        <button type="button" class="modal-close" aria-label="关闭小结" on:click={() => { showSummary = false }}>×</button>
      </div>
      <pre class="summary-pre nums">{summaryText}</pre>
      <div class="modal-actions">
        <button type="button" class="btn btn-ink" on:click={handleCopySummary}>
          {copied ? "✓ 已复制到剪贴板" : "一键复制小结"}
        </button>
        <button type="button" class="btn" on:click={() => { showSummary = false }}>关闭</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .avoid-card { margin-top: 1.1rem; min-width: 0; }
  .avoid-card h2 { margin: 0; font-size: 1.1rem; }
  .stage-plan {
    --warn: #c2552d;
    --warn-bg: rgba(194, 85, 45, 0.12);
    --ochre: #b07d2b;
    --track: rgba(20, 20, 20, 0.08);
    width: min(100% - 2.5rem, 46rem);
    text-align: left;
  }

  @media (prefers-color-scheme: dark) {
    .stage-plan {
      --warn: #e88460;
      --warn-bg: rgba(232, 132, 96, 0.16);
      --ochre: #d9a441;
      --track: rgba(243, 243, 239, 0.12);
    }
  }

  .nums {
    font-variant-numeric: tabular-nums;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .plan-date {
    margin: 0.75rem 0 1.25rem;
    text-align: center;
    font-size: 0.88rem;
    color: var(--ink-soft);
  }

  .card {
    background: var(--slip);
    border: 1px solid var(--line);
    border-radius: 1.15rem;
    box-shadow: var(--shadow);
    padding: 1.2rem 1.25rem;
  }

  /* Budget card */
  .budget-top {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .eyebrow {
    display: block;
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--green-ink);
  }

  .hero-status {
    margin: 0.2rem 0 0;
    font-size: 1.1rem;
    font-weight: 700;
    color: var(--ink);
    line-height: 1.2;
  }

  .hero-status strong {
    font-size: clamp(1.75rem, 4vw, 2.25rem);
    letter-spacing: -0.02em;
  }

  .hero-status .unit {
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .hero-status.is-over,
  .hero-status.is-over .unit {
    color: var(--warn);
  }

  .budget-meta {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .meta-ratio {
    font-size: 0.9rem;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .meta-pct {
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    background: var(--track);
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--ink);
  }

  .meta-pct.is-over {
    background: var(--warn-bg);
    color: var(--warn);
  }

  .progress-track {
    width: 100%;
    height: 6px;
    border-radius: 999px;
    background: var(--track);
    overflow: hidden;
  }

  .progress-main {
    height: 9px;
    margin-top: 0.9rem;
  }

  .progress-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--green);
    transition: width 0.35s var(--ease), background-color 0.2s var(--ease);
  }

  .progress-fill.fill-protein {
    background: var(--green);
  }

  .progress-fill.fill-carbs {
    background: var(--ink);
  }

  .progress-fill.fill-fat {
    background: var(--ochre);
  }

  .progress-fill.is-over {
    background: var(--warn);
  }

  .macro-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.85rem;
    margin-top: 1.15rem;
    padding-top: 1rem;
    border-top: 1px solid var(--line);
  }

  .macro-item {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
  }

  .macro-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.2rem;
  }

  .macro-name {
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .macro-val {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--ink);
  }

  .macro-val.is-over,
  .macro-sub.is-over {
    color: var(--warn);
  }

  .macro-sub {
    font-size: 0.74rem;
    color: var(--ink-soft);
  }

  .target-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
    margin-top: 1.1rem;
    padding-top: 0.95rem;
    border-top: 1px solid var(--line);
  }

  .target-source {
    flex-basis: 100%;
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.82rem;
    line-height: 1.5;
  }

  .target-label {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .preset-group {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .chip {
    min-height: 2rem;
    padding: 0 0.7rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 0.16s var(--ease), color 0.16s var(--ease), border-color 0.16s var(--ease);
  }

  .chip.active {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--paper);
  }

  .target-custom {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    margin-left: auto;
  }

  .target-input {
    width: 4.8rem;
    min-height: 2rem;
    padding: 0.15rem 0.5rem;
    border-radius: 0.55rem;
    border: 1px solid var(--line);
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 700;
    text-align: right;
  }

  .target-unit {
    font-size: 0.78rem;
    color: var(--ink-soft);
  }

  /* Picker card */
  .picker-card {
    margin-top: 1.1rem;
  }

  .picker-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
  }

  .slot-tabs {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .slot-tab {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 2.3rem;
    padding: 0 0.85rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.88rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 0.16s var(--ease), color 0.16s var(--ease), border-color 0.16s var(--ease);
  }

  .slot-tab.active {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--paper);
  }

  .tab-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.25rem;
    height: 1.25rem;
    padding: 0 0.3rem;
    border-radius: 999px;
    background: rgba(47, 158, 91, 0.18);
    color: var(--green-ink);
    font-size: 0.72rem;
  }

  .slot-tab.active .tab-count {
    background: rgba(255, 255, 255, 0.22);
    color: var(--paper);
  }

  .custom-toggle {
    min-height: 2.3rem;
    padding: 0 0.9rem;
    border-radius: 999px;
    border: 1px solid var(--green-ink);
    background: transparent;
    color: var(--green-ink);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 0.16s var(--ease), color 0.16s var(--ease);
  }

  .custom-toggle:hover,
  .custom-toggle.open {
    background: var(--green-ink);
    color: var(--paper);
  }

  .custom-form {
    margin-top: 0.95rem;
    padding: 0.95rem;
    border-radius: 0.9rem;
    background: var(--paper);
    border: 1px solid var(--line);
  }

  .form-row-main {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.65rem;
  }

  @media (min-width: 560px) {
    .form-row-main {
      grid-template-columns: 1.6fr 0.8fr 0.9fr;
    }
  }

  .form-row-opt {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
    margin-top: 0.65rem;
  }

  @media (min-width: 560px) {
    .form-row-opt {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .field span {
    font-size: 0.76rem;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .field input,
  .field select {
    width: 100%;
    min-height: 2.3rem;
    padding: 0.35rem 0.6rem;
    border-radius: 0.55rem;
    border: 1px solid var(--line);
    background: var(--slip);
    color: var(--ink);
    font: inherit;
    font-size: 0.88rem;
  }

  .form-error {
    margin: 0.6rem 0 0;
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--warn);
  }

  .form-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
    margin-top: 0.85rem;
  }

  .btn-sm {
    min-height: 2.35rem;
    padding: 0.35rem 1rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 700;
    cursor: pointer;
  }

  .btn-sm-ink {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--paper);
  }

  .filter-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin-top: 1rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--line);
  }

  .cat-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .cat-pill {
    min-height: 2rem;
    padding: 0 0.7rem;
    border-radius: 999px;
    border: 1px solid transparent;
    background: var(--track);
    color: var(--ink-soft);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 0.16s var(--ease), color 0.16s var(--ease);
  }

  .cat-pill.active {
    background: var(--green-ink);
    color: var(--paper);
  }

  .search-wrap {
    flex: 1 1 10rem;
    max-width: 14rem;
  }

  .search-input {
    width: 100%;
    min-height: 2.1rem;
    padding: 0.25rem 0.7rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-size: 0.84rem;
  }

  .picker-hint {
    margin: 0.75rem 0 0.65rem;
    font-size: 0.82rem;
    color: var(--ink-soft);
  }

  .empty-search {
    margin: 0.5rem 0;
    font-size: 0.9rem;
    color: var(--ink-soft);
  }

  .food-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.55rem;
    max-height: 21rem;
    overflow-y: auto;
    padding-right: 0.15rem;
  }

  @media (min-width: 640px) {
    .food-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .food-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.65rem 0.75rem;
    border-radius: 0.85rem;
    border: 1px solid var(--line);
    background: var(--paper);
    min-width: 0;
  }

  .food-info {
    min-width: 0;
    flex: 1;
  }

  .food-title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.35rem;
  }

  .food-name {
    font-size: 0.94rem;
    font-weight: 700;
    color: var(--ink);
  }

  .food-portion {
    font-size: 0.76rem;
    color: var(--ink-soft);
  }

  .food-macros {
    margin-top: 0.15rem;
    font-size: 0.76rem;
    color: var(--ink-soft);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .food-macros strong {
    color: var(--ink);
  }

  .add-btn {
    flex-shrink: 0;
    width: 2.15rem;
    height: 2.15rem;
    border-radius: 999px;
    border: 1px solid var(--ink);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition: background-color 0.16s var(--ease), color 0.16s var(--ease), transform 0.16s var(--ease);
  }

  .add-btn:hover {
    background: var(--ink);
    color: var(--paper);
  }

  .add-btn.added {
    border-color: var(--green-ink);
    background: var(--green-ink);
    color: var(--paper);
    transform: scale(1.04);
  }

  /* Meal slots */
  .slots-section {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    margin-top: 1.1rem;
  }

  .slot-card {
    padding: 1rem 1.2rem;
    transition: border-color 0.2s var(--ease);
  }

  .slot-card.is-active {
    border-color: var(--green-ink);
  }

  .slot-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.4rem;
  }

  .slot-title-wrap {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
  }

  .slot-name {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    color: var(--green-ink);
  }

  .slot-kcal {
    font-size: 0.92rem;
    font-weight: 700;
    color: var(--ink);
  }

  .slot-macros {
    font-size: 0.78rem;
    color: var(--ink-soft);
  }

  .slot-jump {
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--ink-soft);
    font: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .slot-empty {
    margin: 0.5rem 0 0;
    font-size: 0.86rem;
    color: var(--ink-soft);
  }

  .entry-list {
    list-style: none;
    margin: 0.7rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .entry-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.55rem;
    padding-top: 0.55rem;
    border-top: 1px solid var(--line);
  }

  .entry-main {
    min-width: 0;
    flex: 1 1 12rem;
  }

  .entry-name-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.4rem;
  }

  .entry-name {
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--ink);
  }

  .entry-portion {
    font-size: 0.76rem;
    color: var(--ink-soft);
  }

  .entry-sub {
    margin-top: 0.15rem;
    font-size: 0.78rem;
    color: var(--ink-soft);
  }

  .entry-sub strong {
    color: var(--ink);
  }

  .entry-controls {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .stepper {
    display: inline-flex;
    align-items: center;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--paper);
    overflow: hidden;
  }

  .step-btn {
    width: 1.9rem;
    height: 1.9rem;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.95rem;
    font-weight: 700;
    cursor: pointer;
  }

  .step-btn:hover {
    background: var(--track);
  }

  .step-val {
    min-width: 2.7rem;
    text-align: center;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--ink);
  }

  .remove-btn {
    width: 1.9rem;
    height: 1.9rem;
    border-radius: 999px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--ink-soft);
    font-size: 1.15rem;
    line-height: 1;
    cursor: pointer;
  }

  .remove-btn:hover {
    color: var(--warn);
    background: var(--warn-bg);
  }

  /* Footer */
  .plan-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    margin-top: 1.5rem;
  }

  .clear-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
    transform: none;
  }

  .clear-btn.is-confirm {
    color: var(--warn);
    border-color: var(--warn);
  }

  .plan-footnote {
    margin: 0.9rem auto 0;
    max-width: 34em;
    text-align: center;
    font-size: 0.8rem;
    color: var(--ink-soft);
    line-height: 1.6;
  }

  /* Summary modal */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.25rem;
    background: rgba(20, 20, 20, 0.46);
    backdrop-filter: blur(4px);
  }

  .modal-card {
    width: min(100%, 34rem);
    max-height: 85vh;
    overflow-y: auto;
    padding: 1.3rem 1.35rem;
    border-radius: 1.2rem;
    background: var(--slip);
    border: 1px solid var(--line);
    box-shadow: 0 24px 56px rgba(0, 0, 0, 0.24);
    text-align: left;
  }

  .modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .modal-head h2 {
    margin: 0;
    font-size: 1.12rem;
    font-weight: 700;
    color: var(--ink);
  }

  .modal-close {
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--ink);
    font-size: 1.25rem;
    line-height: 1;
    cursor: pointer;
  }

  .summary-pre {
    margin: 0.95rem 0 0;
    padding: 0.95rem 1rem;
    border-radius: 0.85rem;
    border: 1px solid var(--line);
    background: var(--paper);
    color: var(--ink);
    font-family: var(--font);
    font-size: 0.88rem;
    line-height: 1.65;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .modal-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.6rem;
    margin-top: 1.1rem;
  }

  @media (max-width: 520px) {
    .card {
      padding: 1rem;
    }

    .macro-grid {
      gap: 0.6rem;
    }

    .macro-head {
      flex-direction: column;
      align-items: flex-start;
      gap: 0.1rem;
    }

    .macro-val {
      font-size: 0.78rem;
      white-space: nowrap;
    }

    .target-custom {
      margin-left: 0;
    }

    .search-wrap {
      max-width: none;
    }
  }
</style>
