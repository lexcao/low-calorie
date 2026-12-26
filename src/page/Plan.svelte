<script>
  import { loadSyncedTarget } from "../helper/targets.mjs";
  import { loadDishes, dishConflicts, drawDish, availableDishes } from "../helper/dishes.mjs";
  import { loadAvoid } from "../helper/avoid.mjs";
  import AvoidPicker from "../component/AvoidPicker.svelte";
  import { onMount } from "svelte";
  import TopBar from "../component/TopBar.svelte";
  import Icon from "../component/Icon.svelte";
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
  let showAvoid = false;
  let openEntry = "";
  let showAllFoods = false;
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
    dishes = loadDishes(window.localStorage);
    avoid = loadAvoid(window.localStorage);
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
  const slotIcon = { breakfast: "sunrise", lunch: "sun", dinner: "moon", snack: "apple" };
  const catIcon = { sancan: "salad", takeout: "soup", home: "utensils", mine: "book" };
</script>

<main class="workbench">
  <TopBar title={dateLabel} sideHref="/#/day" sideLabel="抽一天" />

  <div class="page-head">
    <div>
      <h2 class="page-title">今日搭配与热量预算</h2>
      <p class="page-sub">{dateLabel}</p>
    </div>
  </div>

  <!-- Top Full-Width Budget Ledger -->
  <section class="panel budget-panel" aria-label="今日热量与营养预算">
    <div class="budget-main">
      <div class="budget-hero">
        <span class="budget-tag">今日热量预算</span>
        <p class="hero-status" class:is-over={budget.calories.isOver}>
          {#if budget.calories.isOver}
            超出 <strong class="nums">{budget.calories.overBy}</strong> <span class="unit">kcal</span>
          {:else}
            剩余 <strong class="nums">{budget.calories.remaining}</strong> <span class="unit">kcal</span>
          {/if}
        </p>
        <div class="budget-ratio nums">
          <span>已安排 {budget.calories.consumed} / {budget.calories.target} kcal</span>
          <span class="pct-pill" class:is-over={budget.calories.isOver}>{budget.calories.rawPercent}%</span>
        </div>
        <div
          class="progress-track progress-main"
          role="progressbar"
          aria-label="今日热量摄入进度"
          aria-valuenow={budget.calories.consumed}
          aria-valuemin="0"
          aria-valuemax={budget.calories.target}
        >
          <div class="progress-fill" class:is-over={budget.calories.isOver} style="width: {budget.calories.barPercent}%"></div>
        </div>
      </div>

      <p class="macro-line nums">
        <span class:is-over={budget.protein.isOver}>蛋白质 {budget.protein.consumed}/{budget.protein.target}g</span>
        <span class:is-over={budget.carbs.isOver}>碳水 {budget.carbs.consumed}/{budget.carbs.target}g</span>
        <span class:is-over={budget.fat.isOver}>脂肪 {budget.fat.consumed}/{budget.fat.target}g</span>
      </p>
    </div>

    <details class="fold target-fold">
    <summary class="fold-sum nums">目标 {plan.calorieTarget} kcal</summary>
    <div class="target-bar">
      <span class="target-label">每日目标</span>
      <div class="preset-group" role="group" aria-label="热量目标档位">
        {#each CALORIE_PRESETS as preset}
          <button
            type="button"
            class="btn btn-sm nums"
            class:is-active={plan.calorieTarget === preset}
            on:click={() => handleSelectPreset(preset)}
          >{preset}</button>
        {/each}
      </div>
      <form class="target-custom" on:submit|preventDefault={handleApplyCustomTarget}>
        <label class="sr-only" for="custom-target-input">自定义每日热量目标</label>
        <input
          id="custom-target-input"
          class="field-input target-input nums"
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
      <span class="target-source">
        {#if synced !== null && plan.calorieTarget === synced}已同步计算器 · {/if}
        <a href="/#/targets"><Icon name="calculator" size={15} />热量目标计算器</a>
      </span>
    </div>
    </details>
  </section>

  <!-- 2-Column Split Workbench: Picker + Today's 4 Meals -->
  <div class="plan-grid">
    <!-- Left: Quick Food Picker -->
    <section class="panel picker-panel" aria-label="快速加入食物">
      <div class="picker-top">
        <div class="seg-tabs" role="tablist" aria-label="选择餐次">
          {#each slotGroups as group}
            <button
              type="button"
              role="tab"
              aria-selected={activeSlot === group.id}
              class="seg-tab"
              class:is-active={activeSlot === group.id}
              on:click={() => { activeSlot = group.id; }}
            >
              <Icon name={slotIcon[group.id]} size={16} />{group.label}{#if group.items.length > 0}<span class="tab-cnt nums"> {group.items.length}</span>{/if}
            </button>
          {/each}
        </div>
      </div>


      <div class="filter-bar">
        <div class="cat-tabs" role="tablist" aria-label="食物分类">
          {#each [...FOOD_CATEGORIES, { id: "mine", label: "我的菜品库" }] as cat}
            <button
              type="button"
              role="tab"
              aria-selected={!searchQuery.trim() && activeCategory === cat.id}
              class="cat-btn"
              class:is-active={!searchQuery.trim() && activeCategory === cat.id}
              on:click={() => { activeCategory = cat.id; searchQuery = ""; }}
            >{cat.label}</button>
          {/each}
        </div>
        <div class="search-wrap">
          <label class="sr-only" for="food-search">筛选食材或菜名</label>
          <input
            id="food-search"
            type="search"
            class="field-input search-input"
            placeholder="搜食材或外食..."
            bind:value={searchQuery}
          />
        </div>
      </div>


      {#if activeCategory === "mine" && !availableDishes(dishes, avoid).length}
        <p class="empty-msg">{drawDish(dishes, avoid).error} <a href="/#/library">前往菜品库</a></p>
      {/if}

      {#if filteredFoods.length === 0 && !(activeCategory === "mine" && !dishes.length)}
        <p class="empty-msg">没找到「{searchQuery}」，可在列表下方「自定义食物」直接记录。</p>
      {:else if filteredFoods.length > 0}
        <div class="food-list">
          {#each (showAllFoods || searchQuery.trim() ? filteredFoods : filteredFoods.slice(0, 6)) as food (food.id)}
            <div class="food-row">
              <div class="food-info">
                <div class="food-title">
                  <strong>{food.name}</strong>
                  <span class="food-portion">{food.portion}</span>
                  {#if food.source === "dish" && dishConflicts(food, avoid).length}
                    <span class="conflict-tag">含忌口：{dishConflicts(food, avoid).join("、")}</span>
                  {/if}
                </div>
                <span class="food-kcal nums">{food.calories} kcal</span>
              </div>
              <button
                type="button"
                class="add-btn"
                class:is-added={justAddedId === food.id}
                disabled={food.source === "dish" && dishConflicts(food, avoid).length > 0}
                aria-label={`将${food.name}加入${activeSlotLabel}`}
                on:click={() => handleQuickAdd(food)}
              ><Icon name={justAddedId === food.id ? "check" : "plus"} size={16} /></button>
            </div>
          {/each}
        </div>
      {/if}

      {#if !searchQuery.trim() && filteredFoods.length > 6}
        <p class="picker-more">
          <button type="button" class="btn btn-ghost btn-sm" aria-expanded={showAllFoods} on:click={() => { showAllFoods = !showAllFoods; }}>
            {showAllFoods ? "收起" : `显示全部 ${filteredFoods.length} 项`}
          </button>
        </p>
      {/if}

      {#if showCustomForm}
        <form class="custom-form" on:submit|preventDefault={handleCustomSubmit}>
          <div class="custom-grid">
            <label class="field span2">
              <span>食物名称 *</span>
              <input class="field-input" type="text" placeholder="例如：燕麦拿铁不加糖" maxlength="32" bind:value={customName} />
            </label>
            <label class="field">
              <span>餐次</span>
              <select class="field-select" bind:value={customSlot}>
                {#each MEAL_SLOTS as slot}<option value={slot.id}>{slot.label}</option>{/each}
              </select>
            </label>
            <label class="field">
              <span>热量 (kcal) *</span>
              <input class="field-input nums" type="number" min="1" max="5000" step="1" placeholder="160" bind:value={customCalories} />
            </label>
            <label class="field">
              <span>蛋白质 (g)</span>
              <input class="field-input nums" type="number" min="0" max="500" step="0.1" placeholder="选填" bind:value={customProtein} />
            </label>
            <label class="field">
              <span>碳水 (g)</span>
              <input class="field-input nums" type="number" min="0" max="500" step="0.1" placeholder="选填" bind:value={customCarbs} />
            </label>
            <label class="field">
              <span>脂肪 (g)</span>
              <input class="field-input nums" type="number" min="0" max="500" step="0.1" placeholder="选填" bind:value={customFat} />
            </label>
            <label class="field">
              <span>分量备注</span>
              <input class="field-input" type="text" maxlength="20" placeholder="如 1杯" bind:value={customPortion} />
            </label>
          </div>
          {#if customError}
            <p class="banner banner-warn" role="alert" style="margin: 0.5rem 0;">{customError}</p>
          {/if}
          <div class="custom-acts">
            <button type="submit" class="btn btn-ink btn-sm">添加到{(MEAL_SLOTS.find(s => s.id === customSlot) || MEAL_SLOTS[0]).label}</button>
            <button type="button" class="btn btn-ghost btn-sm" on:click={() => { showCustomForm = false; customError = ""; }}>取消</button>
          </div>
        </form>
      {/if}

      <p class="picker-more">
        <button type="button" class="btn btn-ghost btn-sm" on:click={toggleCustomForm}>
          <Icon name={showCustomForm ? "chevron-up" : "plus"} size={15} />{showCustomForm ? "收起自定义" : "自定义食物"}
        </button>
      </p>
    </section>

    <!-- Right: Today's meals, only the ones with food -->
    <div class="slots-col">
      <section class="panel" aria-label="今日三餐明细">
        <div class="panel-head">
          <h3>今日餐单</h3>
        </div>

        {#if plan.entries.length === 0}
          <p class="slot-empty">还没有安排。从左侧选食物，加入{activeSlotLabel}。</p>
        {:else}
        <div class="slots-list">
          {#each slotGroups.filter((g) => g.items.length > 0) as group (group.id)}
            <article class="slot-block" class:is-active={activeSlot === group.id}>
              <header class="slot-head">
                <div class="slot-title-wrap">
                  <h4 class="slot-name"><Icon name={slotIcon[group.id]} size={16} />{group.label}</h4>
                  <span class="slot-kcal nums">{group.totals.calories} kcal</span>
                </div>
              </header>
              <ul class="entry-list">
                {#each group.items as entry (entry.id)}
                  <li class="entry-row" class:is-open={openEntry === entry.id}>
                    <button
                      type="button"
                      class="entry-main entry-trigger"
                      aria-expanded={openEntry === entry.id}
                      aria-label={`${openEntry === entry.id ? "收起" : "调整"}${entry.name}`}
                      on:click={() => { openEntry = openEntry === entry.id ? "" : entry.id; }}
                    >
                      <span class="entry-name-line">
                        <strong>{entry.name}</strong>
                        {#if entry.servings !== 1}<span class="entry-portion nums">×{entry.servings}</span>{/if}
                      </span>
                      <span class="entry-kcal nums">{Math.round(entry.calories * entry.servings)} kcal</span>
                    </button>
                    {#if openEntry === entry.id}
                      <div class="entry-controls">
                        <span class="entry-sub nums">蛋 {(Math.round(entry.protein * entry.servings * 10) / 10)}g · 碳 {(Math.round(entry.carbs * entry.servings * 10) / 10)}g · 脂 {(Math.round(entry.fat * entry.servings * 10) / 10)}g</span>
                        <div class="stepper" role="group" aria-label={`${entry.name}份数`}>
                          <button type="button" class="step-btn" aria-label="减少0.5份" on:click={() => handleStepServing(entry.id, -0.5)}>−</button>
                          <span class="step-val nums">{entry.servings}份</span>
                          <button type="button" class="step-btn" aria-label="增加0.5份" on:click={() => handleStepServing(entry.id, 0.5)}>＋</button>
                        </div>
                        <button type="button" class="remove-btn" aria-label={`删除${entry.name}`} on:click={() => handleRemoveEntry(entry.id)}><Icon name="x" size={15} /></button>
                      </div>
                    {/if}
                  </li>
                {/each}
              </ul>
            </article>
          {/each}
        </div>
        {/if}
      </section>

      <details class="fold plan-more">
        <summary class="fold-sum">更多</summary>
        <div class="slot-foot-acts plan-secondary">
          <button type="button" class="btn btn-ghost btn-sm" on:click={() => { showSummary = true; copied = false; }}><Icon name="copy" size={15} />生成小结</button>
          <button
            type="button"
            class="btn btn-sm"
            class:clear-confirm={confirmClear}
            class:btn-ghost={!confirmClear}
            disabled={plan.entries.length === 0}
            on:click={handleClearToday}
          >{confirmClear ? "确认清空？" : "清空今日"}</button>
        </div>
        <div class="avoid-panel">
          <button type="button" class="avoid-toggle" on:click={() => showAvoid = !showAvoid} aria-expanded={showAvoid}>
            <span class="avoid-title"><Icon name="ban" size={16} /><strong>忌口设置</strong>{avoid.length ? `（已避开 ${avoid.length} 项）` : '（未设置）'}</span>
            <span class="avoid-state">{showAvoid ? '收起' : '展开'}<Icon name={showAvoid ? "chevron-up" : "chevron-down"} size={15} /></span>
          </button>
          {#if showAvoid}
            <div class="avoid-inner">
              <AvoidPicker bind:avoid />
            </div>
          {/if}
        </div>
        <p class="plan-footnote">记录仅存当前浏览器本地；热量与营养素按常见分量估算，仅供日常搭配参考。</p>
      </details>
    </div>
  </div>
</main>

{#if showSummary}
  <div class="modal-backdrop" role="presentation" on:click|self={() => { showSummary = false; }}>
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="summary-title">
      <div class="modal-head">
        <h3 id="summary-title">今日三餐搭配小结</h3>
        <button type="button" class="modal-close" aria-label="关闭小结" on:click={() => { showSummary = false; }}>×</button>
      </div>
      <pre class="summary-pre nums">{summaryText}</pre>
      <div class="modal-actions">
        <button type="button" class="btn btn-ink btn-sm" on:click={handleCopySummary}>
          {copied ? "✓ 已复制到剪贴板" : "一键复制小结"}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" on:click={() => { showSummary = false; }}>关闭</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .head-links { display: flex; flex-wrap: wrap; gap: 0.5rem; }

  .budget-main {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    align-items: center;
  }

  @media (min-width: 820px) {
    .budget-main {
      grid-template-columns: 1fr 1.35fr;
    }
  }

  .budget-tag {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--ink-muted);
  }

  .hero-status {
    margin: 0.15rem 0 0;
    font-size: 1rem;
    font-weight: 700;
    color: var(--ink);
  }

  .hero-status strong {
    font-size: clamp(1.85rem, 3.2vw, 2.35rem);
    line-height: 1.05;
    margin: 0 0.1rem;
  }

  .hero-status.is-over { color: var(--stamp); }
  .unit { font-size: 0.9rem; font-weight: 400; color: var(--ink-soft); }

  .budget-ratio {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin: 0.5rem 0 0.35rem;
    font-size: 0.82rem;
    color: var(--ink-soft);
  }

  .pct-pill {
    padding: 0.08rem 0.4rem;
    border-radius: 2px;
    background: var(--surface-alt);
    font-weight: 700;
    color: var(--ink);
  }
  .pct-pill.is-over { background: var(--stamp-tint); color: var(--stamp); }

  .progress-track {
    height: 5px;
    background: var(--track);
    border-radius: 2px;
    overflow: hidden;
  }
  .progress-main { height: 7px; }
  .progress-fill { height: 100%; background: var(--accent); transition: width 0.25s var(--ease); }
  .progress-fill.fill-protein { background: var(--indigo); }
  .progress-fill.fill-carbs { background: var(--accent); }
  .progress-fill.fill-fat { background: var(--ochre); }
  .progress-fill.is-over { background: var(--stamp); }

  .macro-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.85rem;
  }

  @media (max-width: 520px) {
    .macro-grid { grid-template-columns: 1fr; gap: 0.6rem; }
  }

  .macro-head {
    display: flex;
    justify-content: space-between;
    gap: 0.35rem;
    font-size: 0.8rem;
    margin-bottom: 0.3rem;
  }
  .macro-name { font-weight: 700; color: var(--ink-soft); }
  .macro-val { font-weight: 700; }
  .macro-val.is-over, .macro-sub.is-over { color: var(--stamp); }
  .macro-sub { display: block; margin-top: 0.25rem; font-size: 0.76rem; color: var(--ink-muted); }

  .target-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem 0.75rem;
    margin-top: 1rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--line);
  }
  .target-label { font-size: 0.82rem; font-weight: 700; color: var(--ink-soft); }
  .preset-group { display: flex; flex-wrap: wrap; gap: 0.3rem; }
  .target-custom { display: inline-flex; align-items: center; gap: 0.35rem; }
  .target-input { width: 5.2rem; min-height: 2rem; padding: 0.2rem 0.45rem; font-size: 0.84rem; text-align: right; }
  .target-unit { font-size: 0.8rem; color: var(--ink-muted); }
  .target-source { margin-left: auto; font-size: 0.8rem; color: var(--ink-muted); }
  .target-source a { color: var(--accent-ink); font-weight: 700; text-decoration: none; }
  .target-source a:hover { text-decoration: underline; }

  .plan-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    margin-top: 1.25rem;
    align-items: start;
  }

  @media (min-width: 900px) {
    .plan-grid {
      grid-template-columns: 1.08fr 0.95fr;
    }
  }

  .picker-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin-bottom: 0.85rem;
  }
  .tab-cnt { opacity: 0.75; font-size: 0.76rem; }

  .custom-form {
    padding: 0.85rem;
    margin-bottom: 0.9rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
  }
  .custom-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
  }
  .field { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.78rem; font-weight: 700; color: var(--ink-soft); min-width: 0; }
  .span2 { grid-column: span 2; }
  .custom-acts { display: flex; gap: 0.5rem; margin-top: 0.75rem; }

  .filter-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid var(--line);
  }
  .cat-tabs { display: flex; flex-wrap: wrap; gap: 0.3rem; }
  .cat-btn {
    padding: 0.28rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink-soft);
    font: inherit;
    font-size: 0.76rem;
    font-weight: 400;
    cursor: pointer;
  }
  .cat-btn.is-active { border-color: var(--accent); background: var(--accent-tint); color: var(--accent-ink); }
  .search-wrap { flex: 1 1 10rem; max-width: 14rem; }
  .search-input { min-height: 2.05rem; padding: 0.25rem 0.6rem; font-size: 0.84rem; }

  .picker-hint { margin: 0.6rem 0; font-size: 0.8rem; color: var(--ink-muted); }
  .empty-msg { margin: 0.75rem 0; font-size: 0.86rem; color: var(--ink-soft); }
  .empty-msg a { color: var(--accent-ink); font-weight: 700; }

  .food-list {
    display: flex;
    flex-direction: column;
    max-height: 29rem;
    overflow-y: auto;
  }
  .food-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.55rem 0;
    border-bottom: 1px solid var(--line);
  }
  .food-row:last-child { border-bottom: 0; }
  .food-info { min-width: 0; }
  .food-title { display: flex; align-items: baseline; gap: 0.45rem; flex-wrap: wrap; font-size: 0.9rem; }
  .food-portion { font-size: 0.78rem; color: var(--ink-muted); }
  .conflict-tag { font-size: 0.74rem; color: var(--stamp); font-weight: 700; }
  .food-macros { font-size: 0.78rem; color: var(--ink-soft); margin-top: 0.15rem; }
  .add-btn {
    width: 2.1rem;
    height: 2.1rem;
    flex-shrink: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .add-btn:hover:not(:disabled) { background: var(--ink); color: var(--paper); }
  .add-btn.is-added { background: var(--accent); border-color: var(--accent); color: #ffffff; }
  .add-btn:disabled { opacity: 0.4; cursor: not-allowed; }

  .slots-col { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
  .slot-foot-acts { display: flex; gap: 0.4rem; }

  .slots-list { display: flex; flex-direction: column; gap: 0.75rem; }
  .slot-block {
    padding: 0.75rem 0.85rem;
    border: 1px solid var(--line);
    border-left: 3px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
  }
  .slot-block.is-active { border-left-color: var(--accent); background: var(--surface); }

  .slot-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .slot-title-wrap { display: flex; align-items: baseline; gap: 0.5rem; }
  .slot-name { margin: 0; font-size: 0.92rem; font-weight: 700; }
  .slot-kcal { font-size: 0.84rem; font-weight: 700; color: var(--accent-ink); }
  .slot-macros { font-size: 0.76rem; color: var(--ink-muted); }
  .slot-empty { margin: 0.35rem 0 0; font-size: 0.8rem; color: var(--ink-muted); }

  .entry-list { list-style: none; padding: 0; margin: 0.5rem 0 0; }
  .entry-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0.45rem 0;
    border-top: 1px dashed var(--line);
  }
  .entry-main { min-width: 0; flex: 1 1 9rem; }
  .entry-name-line { display: flex; align-items: baseline; gap: 0.4rem; font-size: 0.88rem; }
  .entry-portion { font-size: 0.76rem; color: var(--ink-muted); }
  .entry-sub { font-size: 0.76rem; color: var(--ink-soft); margin-top: 0.1rem; }

  .entry-controls { display: inline-flex; align-items: center; gap: 0.35rem; }
  .stepper { display: inline-flex; align-items: center; }
  .step-btn {
    width: 1.7rem;
    height: 1.7rem;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .step-val { padding: 0 0.35rem; font-size: 0.76rem; font-weight: 700; }
  .remove-btn {
    width: 1.75rem;
    height: 1.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink-muted);
    font: inherit;
    cursor: pointer;
  }
  .remove-btn:hover { border-color: var(--stamp); color: var(--stamp); }

  .avoid-toggle {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.88rem;
    padding: 0;
    cursor: pointer;
  }
  .avoid-inner { margin-top: 0.85rem; padding-top: 0.75rem; border-top: 1px solid var(--line); }

  .plan-footnote { margin: 0; font-size: 0.78rem; color: var(--ink-muted); }

  /* Summary Modal */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(20, 25, 23, 0.55);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 50;
  }
  .modal-card {
    width: min(100%, 30rem);
    background: var(--surface);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    padding: 1.2rem;
  }
  .modal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.75rem; }
  .modal-head h3 { margin: 0; font-size: 1rem; }
  .modal-close { border: 0; background: transparent; font-size: 1.35rem; color: var(--ink-soft); cursor: pointer; }
  .summary-pre {
    margin: 0;
    padding: 0.85rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    font-family: var(--font);
    font-size: 0.84rem;
    line-height: 1.6;
    white-space: pre-wrap;
    max-height: 55vh;
    overflow-y: auto;
  }
  .modal-actions { display: flex; gap: 0.5rem; margin-top: 0.9rem; }


  .slot-title-button { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 32px; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
  .clear-confirm { color: var(--stamp); }
  .step-btn, .remove-btn { min-width: 32px; min-height: 32px; border: 0; background: transparent; }
  .picker-more { margin: 0.4rem 0 0; }
  .plan-secondary { display: flex; justify-content: flex-start; gap: 0.9rem; margin-top: 0.9rem; }
  .macro-line { display: flex; flex-wrap: wrap; gap: 0.35rem 1.4rem; margin: 0.9rem 0 0; font-size: 0.84rem; color: var(--ink-muted); }
  .macro-line .is-over { color: var(--stamp); }
  .fold > summary { list-style: none; cursor: pointer; display: inline-flex; align-items: center; gap: 0.35rem; min-height: 2.4rem; color: var(--ink-muted); font-size: 0.88rem; }
  .fold > summary::-webkit-details-marker { display: none; }
  .fold > summary::after { content: "＋"; font-size: 0.78rem; }
  .fold[open] > summary::after { content: "－"; }
  .fold > summary:hover { color: var(--ink); }
  .fold[open] > :not(summary) { animation: fold-in 180ms var(--ease); }
  @keyframes fold-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .fold[open] > :not(summary) { animation: none; } }
  .target-fold { margin-top: 0.6rem; }
  .target-fold .target-bar { margin-top: 0.2rem !important; }
  .food-row .food-info { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; flex: 1 1 auto; }
  .food-kcal { font-size: 0.84rem; color: var(--ink-muted); white-space: nowrap; margin-left: auto; }
  .entry-trigger { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; width: 100%; padding: 0.2rem 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .entry-kcal { font-size: 0.84rem; color: var(--ink-muted); white-space: nowrap; }
  .entry-row.is-open .entry-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 0.4rem 0.9rem; width: 100%; padding: 0.2rem 0 0.4rem; animation: fold-in 180ms var(--ease); }
  .plan-more { margin-top: 1.6rem; }
  .plan-more .avoid-panel { margin-top: 0.6rem; }
  .plan-more .plan-footnote { margin-top: 0.9rem; }
  .slot-empty { margin: 0; color: var(--ink-muted); font-size: 0.9rem; }
</style>
