<script>
  import DishDraw from "../component/DishDraw.svelte";
  import {onMount} from "svelte";
  import {drawDay, loadAvoid} from "../helper/avoid.mjs";
  import {
    addEntryToPlan,
    buildDrawnBreakfastFood,
    buildDrawnMealFood,
    formatDateKey,
    loadPlanFromStorage,
    savePlanToStorage,
  } from "../helper/planner.mjs";
  import TopBar from "../component/TopBar.svelte";
  import Sticks from "../component/Sticks.svelte";
  import Slip from "../component/Slip.svelte";

  let oneDay = null
  let error = ""
  let date = new Date()
  let token = 0
  let savedDay = false

  const dateLabel = () => date.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  })

  const mealText = (meal) => `${meal.cooking} · ${meal.meat} / ${meal.vegetable} / ${meal.carbohydrate} / ${meal.fruit}`

  const redraw = () => {
    const result = drawDay(loadAvoid(window.localStorage))
    oneDay = result.day
    error = result.error
    if (oneDay) oneDay.time = date
    token += 1
    savedDay = false
  }

  onMount(redraw)

  const addWholeDayToPlan = () => {
    if (typeof window === "undefined") return
    const dateKey = formatDateKey()
    let plan = loadPlanFromStorage(window.localStorage, dateKey)
    plan = addEntryToPlan(plan, buildDrawnBreakfastFood(oneDay.breakfast), "breakfast")
    plan = addEntryToPlan(plan, buildDrawnMealFood(oneDay.lunch), "lunch")
    plan = addEntryToPlan(plan, buildDrawnMealFood(oneDay.dinner), "dinner")
    savePlanToStorage(window.localStorage, plan)
    savedDay = true
  }
</script>

<div class="stage">
  <TopBar title={dateLabel()} sideHref="/#/week" sideLabel="抽一周"/>
  {#if error}<p class="quiet" role="alert">{error}</p>{/if}
  {#if oneDay}
  {#key token}
    <div class="ritual">
      <Sticks/>
      <div class="slips" aria-live="polite">
        <Slip i={0} lines={[{label: "早餐", text: oneDay.breakfast}]}/>
        <Slip i={1} lines={[{label: "午餐", text: mealText(oneDay.lunch)}]}/>
        <Slip i={2} lines={[{label: "晚餐", text: mealText(oneDay.dinner)}]}/>
      </div>
    </div>
  {/key}
  {/if}
  <div class="again day-actions">
    <button class="btn btn-text" type="button" on:click={redraw}>再抽一次</button>
    {#if oneDay}<button class="btn day-plan-btn" type="button" on:click={addWholeDayToPlan}>
      {savedDay ? "✓ 已加入今日搭配" : "＋ 整天加入今日搭配"}
    </button>{/if}
  </div>
  {#if savedDay}
    <p class="day-feedback">
      已写入今日三餐清单 · <a href="/#/plan">前往查看热量与营养预算 →</a>
    </p>
  {/if}
  <DishDraw />
</div>

<style>
  .day-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
  }

  .day-plan-btn {
    border-color: var(--green-ink);
    color: var(--green-ink);
  }

  .day-plan-btn:hover {
    background: var(--green-ink);
    color: var(--paper);
  }

  .day-feedback {
    margin: 0.75rem 0 0;
    font-size: 0.9rem;
    color: var(--green-ink);
    font-weight: 700;
  }

  .day-feedback a {
    color: var(--ink);
    text-underline-offset: 3px;
  }
</style>
