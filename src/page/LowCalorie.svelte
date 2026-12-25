<script>
  import DishDraw from "../component/DishDraw.svelte";
  import {onMount} from "svelte";
  import {drawMeal, loadAvoid} from "../helper/avoid.mjs";
  import {branding} from "../branding.mjs";
  import {
    addEntryToPlan,
    buildDrawnMealFood,
    computeTotals,
    formatDateKey,
    loadPlanFromStorage,
    savePlanToStorage,
  } from "../helper/planner.mjs";
  import Sticks from "../component/Sticks.svelte";
  import Slip from "../component/Slip.svelte";

  let error = ""
  let meal = null
  let token = 0
  let addSlot = "lunch"
  let addedHint = ""
  let todayKcal = 0

  const refreshTodayKcal = () => {
    if (typeof window === "undefined") return
    const plan = loadPlanFromStorage(window.localStorage, formatDateKey())
    todayKcal = computeTotals(plan.entries).calories
  }

  onMount(refreshTodayKcal)

  const drawOne = () => {
    const result = drawMeal(loadAvoid(window.localStorage))
    meal = result.meal
    error = result.error
    token += 1
    addedHint = ""
  }

  const addDrawnToToday = () => {
    if (!meal || typeof window === "undefined") return
    const dateKey = formatDateKey()
    const plan = loadPlanFromStorage(window.localStorage, dateKey)
    const food = buildDrawnMealFood(meal)
    const updated = addEntryToPlan(plan, food, addSlot)
    savePlanToStorage(window.localStorage, updated)
    todayKcal = computeTotals(updated.entries).calories
    addedHint = addSlot === "lunch" ? "已加入今日午餐" : "已加入今日晚餐"
  }
</script>

<div class="stage">
  <p class="tagline">{branding.tagline}</p>
  <div class="actions">
    <a class="btn" href="/#/targets">热量目标</a>
    <a class="btn" href="/#/log">饮食打卡</a>
    <a class="btn btn-ink" href="/#/day">抽一天</a>
    <a class="btn" href="/#/week">抽一周</a>
    <a class="btn btn-plan" href="/#/plan">
      <span>今日搭配</span>
      {#if todayKcal > 0}
        <span class="kcal-badge">{todayKcal} kcal</span>
      {/if}
    </a>
  </div>
  <div class="actions">
    <button class="btn btn-text" type="button" on:click={drawOne}>
      {meal ? "再抽一次" : "抽一餐"}
    </button>
  </div>
  <div aria-live="polite">
    {#if meal}
      {#key token}
        <div class="ritual">
          <Sticks/>
          <div class="slips">
            <Slip i={0} lines={[{label: meal.cooking, text: `${meal.meat} / ${meal.vegetable} / ${meal.carbohydrate} / ${meal.fruit}`}]}/>
          </div>
          <div class="draw-bridge">
            <div class="slot-toggle" role="group" aria-label="选择加入餐次">
              <button
                type="button"
                class="mini-pill"
                class:active={addSlot === "lunch"}
                on:click={() => { addSlot = "lunch"; addedHint = "" }}
              >午餐</button>
              <button
                type="button"
                class="mini-pill"
                class:active={addSlot === "dinner"}
                on:click={() => { addSlot = "dinner"; addedHint = "" }}
              >晚餐</button>
            </div>
            <button type="button" class="mini-action" on:click={addDrawnToToday}>
              ＋ 加入今日搭配
            </button>
          </div>
          {#if addedHint}
            <p class="bridge-feedback">
              {addedHint} · <a href="/#/plan">查看今日预算 →</a>
            </p>
          {/if}
        </div>
      {/key}
    {:else if error}
      <p class="quiet" role="alert">{error}</p>
    {:else}
      <p class="quiet">还没抽。抽一天看三餐，在这里抽一餐，或直接进入今日搭配控预算。</p>
    {/if}
  </div>
  <DishDraw />
</div>

<style>
  .btn-plan {
    gap: 0.45rem;
    border-color: var(--green-ink);
    color: var(--green-ink);
  }

  .btn-plan:hover {
    background: var(--green-ink);
    color: var(--paper);
  }

  .kcal-badge {
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
    opacity: 0.9;
  }

  .draw-bridge {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.55rem;
    margin-top: 0.95rem;
  }

  .slot-toggle {
    display: inline-flex;
    padding: 0.2rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--slip);
  }

  .mini-pill {
    min-height: 2rem;
    padding: 0 0.75rem;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--ink-soft);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 0.16s var(--ease), color 0.16s var(--ease);
  }

  .mini-pill.active {
    background: var(--ink);
    color: var(--paper);
  }

  .mini-action {
    min-height: 2.35rem;
    padding: 0.35rem 0.95rem;
    border-radius: 999px;
    border: 1px solid var(--green-ink);
    background: transparent;
    color: var(--green-ink);
    font: inherit;
    font-size: 0.88rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 0.16s var(--ease), color 0.16s var(--ease), transform 0.16s var(--ease);
  }

  .mini-action:hover {
    background: var(--green-ink);
    color: var(--paper);
    transform: translateY(-1px);
  }

  .bridge-feedback {
    margin: 0.6rem 0 0;
    font-size: 0.88rem;
    color: var(--green-ink);
    font-weight: 700;
  }

  .bridge-feedback a {
    color: var(--ink);
    text-underline-offset: 3px;
  }
</style>
