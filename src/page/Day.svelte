<script>
  import DishDraw from "../component/DishDraw.svelte";
  import { onMount } from "svelte";
  import { drawDay, loadAvoid } from "../helper/avoid.mjs";
  import {
    addEntryToPlan,
    buildDrawnBreakfastFood,
    buildDrawnMealFood,
    formatDateKey,
    loadPlanFromStorage,
    savePlanToStorage,
  } from "../helper/planner.mjs";
  import TopBar from "../component/TopBar.svelte";
  import Icon from '../component/Icon.svelte';
  import Slip from "../component/Slip.svelte";

  let oneDay = null;
  let error = "";
  let date = new Date();
  let token = 0;
  let savedDay = false;

  const dateLabel = () => date.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  const mealText = (meal) => `${meal.cooking} · ${meal.meat} / ${meal.vegetable} / ${meal.carbohydrate} / ${meal.fruit}`;

  const redraw = () => {
    const result = drawDay(loadAvoid(window.localStorage));
    oneDay = result.day;
    error = result.error;
    if (oneDay) oneDay.time = date;
    token += 1;
    savedDay = false;
  };

  onMount(redraw);

  const addWholeDayToPlan = () => {
    if (typeof window === "undefined" || !oneDay) return;
    const dateKey = formatDateKey();
    let plan = loadPlanFromStorage(window.localStorage, dateKey);
    plan = addEntryToPlan(plan, buildDrawnBreakfastFood(oneDay.breakfast), "breakfast");
    plan = addEntryToPlan(plan, buildDrawnMealFood(oneDay.lunch), "lunch");
    plan = addEntryToPlan(plan, buildDrawnMealFood(oneDay.dinner), "dinner");
    savePlanToStorage(window.localStorage, plan);
    savedDay = true;
  };
</script>

<div class="workbench">
  <TopBar title={dateLabel()} sideHref="/#/week" sideLabel="抽一周" />

  <div class="page-head">
    <div>
      <h2 class="page-title">今日三餐签</h2>
      <p class="page-sub">{dateLabel()} · 早餐一项，午晚餐各四类食材</p>
    </div>
    <div class="head-actions">
      <button class="btn btn-ghost" type="button" on:click={redraw}><Icon name="refresh" size={16} />再抽一次</button>
      {#if oneDay}
        <button class="btn btn-accent" type="button" on:click={addWholeDayToPlan}>
          {#if savedDay}<Icon name="check" size={16} />已加入今日搭配{:else}<Icon name="plus" size={16} />整天加入今日搭配{/if}
        </button>
      {/if}
    </div>
  </div>

  <div class="day-grid">
    <section class="panel" aria-label="今日三餐结果">
      {#if error}
        <p class="banner banner-warn" role="alert">{error}</p>
      {/if}
      {#if oneDay}
        {#key token}
          <div class="ritual" style="margin-top: 0;">
            <div class="slips" aria-live="polite">
              <Slip i={0} today={true} lines={[{ label: "早餐", text: oneDay.breakfast }]} />
              <Slip i={1} lines={[{ label: "午餐", text: mealText(oneDay.lunch) }]} />
              <Slip i={2} lines={[{ label: "晚餐", text: mealText(oneDay.dinner) }]} />
            </div>
          </div>
        {/key}
      {/if}
      {#if savedDay}
        <p class="banner banner-ok" style="margin-top: 1rem;">
          已写入今日三餐清单 · <a href="/#/plan" style="color: inherit; font-weight: 700;">前往查看热量与营养预算</a>
        </p>
      {/if}
    </section>

    <aside class="day-side">
      <DishDraw />
    </aside>
  </div>
</div>

<style>
  .head-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
  }

  .day-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    align-items: start;
  }

  @media (min-width: 860px) {
    .day-grid {
      grid-template-columns: 1.35fr 0.85fr;
    }
  }

  .day-side {
    min-width: 0;
  }
</style>
