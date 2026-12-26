<script>
  import DishDraw from "../component/DishDraw.svelte";
  import TopBar from "../component/TopBar.svelte";
  import { onMount } from "svelte";
  import { drawMeal, loadAvoid } from "../helper/avoid.mjs";
  import { branding } from "../branding.mjs";
  import {
    addEntryToPlan,
    buildDrawnMealFood,
    computeTotals,
    formatDateKey,
    loadPlanFromStorage,
    savePlanToStorage,
  } from "../helper/planner.mjs";
  import { loadLog, dayEntries, summarizeEntries } from "../helper/log.mjs";
  import Icon from "../component/Icon.svelte";

  let error = "";
  let meal = null;
  let token = 0;
  let addSlot = "lunch";
  let addedHint = "";
  let todayKcal = 0;
  let todayTarget = 1500;
  let loggedCount = 0;
  let loggedKcal = 0;

  const refreshToday = () => {
    if (typeof window === "undefined") return;
    const key = formatDateKey();
    const plan = loadPlanFromStorage(window.localStorage, key);
    todayKcal = computeTotals(plan.entries).calories;
    todayTarget = plan.calorieTarget || 1500;
    const entries = dayEntries(loadLog(window.localStorage), key);
    loggedCount = entries.length;
    loggedKcal = summarizeEntries(entries).calories;
  };

  onMount(refreshToday);

  const drawOne = () => {
    const result = drawMeal(loadAvoid(window.localStorage));
    meal = result.meal;
    error = result.error;
    token += 1;
    addedHint = "";
  };

  const addDrawnToToday = () => {
    if (!meal || typeof window === "undefined") return;
    const dateKey = formatDateKey();
    const plan = loadPlanFromStorage(window.localStorage, dateKey);
    const food = buildDrawnMealFood(meal);
    const updated = addEntryToPlan(plan, food, addSlot);
    savePlanToStorage(window.localStorage, updated);
    todayKcal = computeTotals(updated.entries).calories;
    addedHint = addSlot === "lunch" ? "已加入今日午餐" : "已加入今日晚餐";
  };
</script>

<div class="workbench home">
  <TopBar />

  <section class="home-draw" aria-label="餐签抽取">
    <h2 class="hero-title">{branding.tagline}</h2>

    <div class="draw-stage" aria-live="polite">
      {#if meal}
        {#key token}
          <div class="ritual drawn">
            <dl class="drawn-slip">
              <div class="drawn-row">
                <dt>做法</dt>
                <dd>{meal.cooking}</dd>
              </div>
              <div class="drawn-row drawn-main">
                <dt>食材</dt>
                <dd>{meal.meat}<span class="sep">、</span>{meal.vegetable}<span class="sep">、</span>{meal.carbohydrate}<span class="sep">、</span>{meal.fruit}</dd>
              </div>
            </dl>
            <div class="draw-bridge">
              <span class="bridge-label">加入</span>
              <div class="text-choice" role="group" aria-label="选择加入餐次">
                <button type="button" class="text-opt" class:is-active={addSlot === "lunch"} aria-pressed={addSlot === "lunch"} on:click={() => { addSlot = "lunch"; addedHint = ""; }}>午餐</button>
                <button type="button" class="text-opt" class:is-active={addSlot === "dinner"} aria-pressed={addSlot === "dinner"} on:click={() => { addSlot = "dinner"; addedHint = ""; }}>晚餐</button>
              </div>
              <button type="button" class="link-btn" on:click={addDrawnToToday}>加入今日搭配</button>
            </div>
            {#if addedHint}
              <p class="bridge-feedback">{addedHint}，<a href="/#/plan">查看今日搭配</a></p>
            {/if}
          </div>
        {/key}
      {:else if error}
        <p class="banner banner-warn" role="alert">{error}</p>
      {/if}
    </div>

    <div class="draw-bar">
      <button class="btn btn-primary btn-lg" type="button" on:click={drawOne}>
        {meal ? "再抽一餐" : "抽一餐"}
      </button>
    </div>

    <p class="draw-alt">
      或者<a href="/#/day"><Icon name="sunrise" size={16} />抽一天</a><a href="/#/week"><Icon name="calendar-days" size={16} />抽一周</a>
    </p>
  </section>

  <footer class="home-foot">
    <a class="foot-item" href="/#/plan">
      <span class="foot-label"><Icon name="utensils" size={16} />今日搭配</span>
      <span class="foot-val nums">{todayKcal} / {todayTarget} kcal</span>
    </a>
    <a class="foot-item" href="/#/log">
      <span class="foot-label"><Icon name="clipboard" size={16} />饮食打卡</span>
      <span class="foot-val nums">{loggedCount > 0 ? `${loggedKcal} kcal · ${loggedCount} 项` : "尚未打卡"}</span>
    </a>
    <details class="lib-draw">
      <summary class="foot-item">
        <span class="foot-label"><Icon name="book" size={16} />菜品库</span>
        <span class="foot-val">从我的菜里抽一道</span>
      </summary>
      <div class="lib-draw-body">
        <DishDraw />
      </div>
    </details>
  </footer>
</div>

<style>
  .home {
    display: flex;
    flex-direction: column;
    min-height: calc(100vh - 7rem);
  }

  .home-draw {
    flex: 1 0 auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: clamp(2.5rem, 9vh, 6rem) 0 clamp(2.5rem, 7vh, 4.5rem);
  }

  .hero-title {
    margin: 0;
    font-size: clamp(1.75rem, 4.2vw, 2.75rem);
    font-weight: 700;
    line-height: 1.3;
    letter-spacing: -0.01em;
    max-width: 16em;
    text-wrap: balance;
  }

  .draw-stage:empty { display: none; }

  .draw-stage {
    width: min(100%, 34rem);
    margin-top: 2.25rem;
  }

  .drawn { margin-top: 0; }

  .drawn-slip {
    margin: 0;
    padding: 1.5rem 0 1.25rem;
    border-top: 1px solid var(--ink);
    border-bottom: 1px solid var(--line);
    text-align: left;
  }

  .drawn-row {
    display: grid;
    grid-template-columns: 3rem 1fr;
    gap: 0.75rem;
    align-items: baseline;
  }

  .drawn-row + .drawn-row { margin-top: 0.6rem; }

  .drawn-row dt {
    color: var(--ink-muted);
    font-size: 0.85rem;
  }

  .drawn-row dd {
    margin: 0;
    font-size: 1.05rem;
  }

  .drawn-main dd {
    font-size: clamp(1.25rem, 2.6vw, 1.6rem);
    font-weight: 700;
    line-height: 1.45;
  }

  .sep { color: var(--ink-muted); font-weight: 400; }

  .draw-bridge {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: baseline;
    gap: 0.35rem 0.9rem;
    margin-top: 1rem;
    font-size: 0.92rem;
    color: var(--ink-soft);
  }

  .text-choice { display: inline-flex; gap: 0.75rem; }

  .text-opt {
    border: 0;
    background: none;
    padding: 0.2rem 0;
    font: inherit;
    color: var(--ink-muted);
    cursor: pointer;
  }

  .text-opt.is-active {
    color: var(--ink);
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 5px;
  }

  .link-btn {
    border: 0;
    background: none;
    padding: 0.2rem 0;
    font: inherit;
    color: var(--accent-ink);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 5px;
  }

  .bridge-feedback {
    margin: 0.6rem 0 0;
    font-size: 0.9rem;
    color: var(--accent-ink);
  }

  .bridge-feedback a { color: inherit; }

  .draw-bar { margin-top: 2.25rem; }

  .draw-alt {
    margin: 1.1rem 0 0;
    color: var(--ink-muted);
    font-size: 0.95rem;
  }

  .draw-alt a {
    color: var(--ink);
    text-decoration: none;
    padding: 0.3rem 0.15rem;
  }

  .draw-alt a:hover { text-decoration: underline; text-underline-offset: 5px; }

  .dot { margin: 0 0.6rem; color: var(--line-strong); opacity: 0.35; }

  .home-foot {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1rem 2rem;
    padding: 1.25rem 0 0.5rem;
    border-top: 1px solid var(--line);
  }

  .foot-item {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    color: var(--ink);
    text-decoration: none;
    min-width: 0;
    cursor: pointer;
  }

  .foot-label { font-size: 0.8rem; color: var(--ink-muted); }
  .foot-val { font-size: 0.95rem; }
  .foot-item:hover .foot-val { text-decoration: underline; text-underline-offset: 4px; }

  .lib-draw { position: relative; min-width: 0; }
  .lib-draw summary { list-style: none; }
  .lib-draw summary::-webkit-details-marker { display: none; }

  .lib-draw-body {
    margin-top: 0.9rem;
  }

  @media (min-width: 720px) {
    .lib-draw-body {
      position: absolute;
      right: 0;
      bottom: calc(100% + 0.75rem);
      width: 22rem;
      padding: 1.1rem 1.2rem;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 10px;
      box-shadow: 0 12px 32px rgba(20, 30, 25, 0.08);
      z-index: 5;
    }
  }

  @media (max-width: 560px) {
    .home-foot { grid-template-columns: 1fr 1fr; }
    .lib-draw { grid-column: 1 / -1; }
  }
</style>
