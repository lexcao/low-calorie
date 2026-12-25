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
  import Sticks from "../component/Sticks.svelte";
  import Slip from "../component/Slip.svelte";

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

<div class="workbench">
  <TopBar />

  <div class="home-grid">
    <section class="panel home-draw" aria-label="餐签抽取">
      <div class="hero-copy">
        <h2 class="hero-title">{branding.tagline}</h2>
        <p class="hero-desc">从固定低卡食材清单里抽出一餐、一天或一周，也可以直接按热量预算搭配与打卡。</p>
      </div>

      <div class="draw-bar">
        <button class="btn btn-ink" type="button" on:click={drawOne}>
          {meal ? "再抽一餐" : "抽一餐"}
        </button>
        <a class="btn" href="/#/day">抽一天</a>
        <a class="btn" href="/#/week">抽一周</a>
      </div>

      <div class="draw-stage" aria-live="polite">
        {#if meal}
          {#key token}
            <div class="ritual">
              <Sticks />
              <div class="slips">
                <Slip i={0} lines={[{ label: meal.cooking, text: `${meal.meat} / ${meal.vegetable} / ${meal.carbohydrate} / ${meal.fruit}` }]} />
              </div>
              <div class="draw-bridge">
                <div class="seg-tabs" role="group" aria-label="选择加入餐次">
                  <button
                    type="button"
                    class="seg-tab"
                    class:is-active={addSlot === "lunch"}
                    on:click={() => { addSlot = "lunch"; addedHint = ""; }}
                  >午餐</button>
                  <button
                    type="button"
                    class="seg-tab"
                    class:is-active={addSlot === "dinner"}
                    on:click={() => { addSlot = "dinner"; addedHint = ""; }}
                  >晚餐</button>
                </div>
                <button type="button" class="btn btn-accent btn-sm" on:click={addDrawnToToday}>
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
          <p class="banner banner-warn" role="alert">{error}</p>
        {:else}
          <div class="empty-ticket">
            <div class="empty-ticket-row">
              <span class="slip-label">做法</span>
              <span class="empty-val">煮 · 煎 · 炒 · 烤</span>
            </div>
            <div class="empty-ticket-row">
              <span class="slip-label">组成</span>
              <span class="empty-val">肉蛋 / 蔬菜 / 主食 / 水果各一项</span>
            </div>
            <p class="empty-note">点击上方「抽一餐」立即出签，或点「抽一天」一次排出三餐。</p>
          </div>
        {/if}
      </div>
    </section>

    <aside class="home-side">
      <section class="panel panel-tight ledger-snapshot" aria-label="今日饮食台账">
        <div class="panel-head">
          <h2>今日台账</h2>
          <a class="side-link" href="/#/targets">设定热量目标 →</a>
        </div>
        <div class="snap-grid">
          <a class="snap-cell" href="/#/plan">
            <span class="snap-label">今日搭配</span>
            <strong class="snap-val nums">{todayKcal} <small>/ {todayTarget} kcal</small></strong>
            <span class="snap-act">管理预算与食材 →</span>
          </a>
          <a class="snap-cell" href="/#/log">
            <span class="snap-label">饮食打卡</span>
            <strong class="snap-val nums">{loggedCount > 0 ? `${loggedKcal} kcal` : "尚未打卡"}</strong>
            <span class="snap-act">{loggedCount > 0 ? `已记 ${loggedCount} 项 · 看趋势 →` : "一键打卡与 7 天复盘 →"}</span>
          </a>
        </div>
        <div class="quick-links">
          <a href="/#/weekly">一周餐单与采购清单</a>
          <a href="/#/library">我的菜品库</a>
          <a href="/#/targets">热量目标计算器</a>
        </div>
      </section>

      <DishDraw />
    </aside>
  </div>
</div>

<style>
  .home-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    align-items: start;
  }

  @media (min-width: 860px) {
    .home-grid {
      grid-template-columns: 1.3fr 0.95fr;
    }
  }

  .hero-title {
    margin: 0;
    font-size: clamp(1.45rem, 2.5vw, 1.95rem);
    font-weight: 700;
    line-height: 1.25;
    letter-spacing: -0.02em;
    max-width: none;
    text-wrap: balance;
  }

  .hero-desc {
    margin: 0.5rem 0 0;
    color: var(--ink-soft);
    font-size: 0.92rem;
    max-width: 42ch;
  }

  .draw-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
    margin-top: 1.25rem;
    padding-bottom: 1.15rem;
    border-bottom: 1px solid var(--line);
  }

  .draw-stage {
    margin-top: 1rem;
  }

  .empty-ticket {
    padding: 1rem 1.1rem;
    border: 1px dashed var(--line);
    border-left: 3px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
  }

  .empty-ticket-row {
    display: grid;
    grid-template-columns: 3.1rem 1fr;
    gap: 0.65rem;
    align-items: baseline;
    margin-top: 0.4rem;
  }

  .empty-ticket-row:first-child { margin-top: 0; }

  .empty-val {
    font-size: 0.94rem;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .empty-note {
    margin: 0.75rem 0 0;
    font-size: 0.84rem;
    color: var(--ink-muted);
  }

  .draw-bridge {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
    margin-top: 0.85rem;
  }

  .bridge-feedback {
    margin: 0.6rem 0 0;
    font-size: 0.86rem;
    font-weight: 700;
    color: var(--accent-ink);
  }

  .bridge-feedback a {
    color: var(--ink);
    text-underline-offset: 3px;
  }

  .home-side {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    min-width: 0;
  }

  .side-link {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--accent-ink);
    text-decoration: none;
  }

  .side-link:hover { text-decoration: underline; }

  .snap-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .snap-cell {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    text-decoration: none;
    min-width: 0;
    transition: border-color 0.14s var(--ease);
  }

  .snap-cell:hover { border-color: var(--accent); }

  .snap-label { font-size: 0.78rem; font-weight: 700; color: var(--ink-muted); }
  .snap-val { font-size: 1.05rem; line-height: 1.25; }
  .snap-val small { font-size: 0.76rem; font-weight: 400; color: var(--ink-soft); }
  .snap-act { font-size: 0.76rem; font-weight: 700; color: var(--accent-ink); margin-top: 0.15rem; }

  .quick-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    margin-top: 0.85rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
    font-size: 0.84rem;
  }

  .quick-links a {
    color: var(--ink-soft);
    text-decoration: none;
    font-weight: 700;
  }

  .quick-links a:hover {
    color: var(--ink);
    text-decoration: underline;
  }

  @media (max-width: 480px) {
    .snap-grid { grid-template-columns: 1fr; }
  }
</style>
