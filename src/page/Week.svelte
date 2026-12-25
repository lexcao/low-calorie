<script>
  import DishDraw from "../component/DishDraw.svelte";
  import TopBar from "../component/TopBar.svelte";
  import Icon from '../component/Icon.svelte';
  import Slip from "../component/Slip.svelte";
  import { onMount } from "svelte";
  import { drawWeek, loadAvoid } from "../helper/avoid.mjs";
  import { weeks } from "../helper/utils";

  let token = 0;
  let days = null;
  let error = "";

  function buildWeek(drawnDays) {
    const today = new Date();
    const dayOfWeek = today.getUTCDay();
    const list = [];
    for (let i = 0; i < 7; i++) {
      const offset = i - dayOfWeek;
      const time = new Date();
      time.setDate(today.getDate() - offset);
      const oneDay = drawnDays[i];
      oneDay.time = time;
      list.unshift(oneDay);
    }
    return list;
  }

  const mealText = (meal) => `${meal.cooking} · ${meal.meat} / ${meal.vegetable} / ${meal.carbohydrate} / ${meal.fruit}`;

  const linesFor = (day) => [
    { label: "早餐", text: day.breakfast },
    { label: "午餐", text: mealText(day.lunch) },
    { label: "晚餐", text: mealText(day.dinner) },
  ];

  const redraw = () => {
    const result = drawWeek(loadAvoid(window.localStorage));
    days = result.days ? buildWeek(result.days) : null;
    error = result.error;
    token += 1;
  };

  onMount(redraw);
</script>

<div class="workbench">
  <TopBar title="一周随机签" sideHref="/#/day" sideLabel="抽一天" />

  <div class="page-head">
    <div>
      <h2 class="page-title">一周三餐签</h2>
      <p class="page-sub">按周日到周六随机排满七天；如需按热量上限生成与采购清单，可前往 <a href="/#/weekly" style="color: var(--accent-ink); font-weight: 700;">一周餐单</a></p>
    </div>
    <button class="btn btn-ink" type="button" on:click={redraw}><Icon name="refresh" size={16} />再抽一次</button>
  </div>

  {#if error}
    <p class="banner banner-warn" role="alert">{error}</p>
  {/if}

  {#if days}
    {#key token}
      <div class="ritual" style="margin-top: 0;">
        <div class="slips-week" aria-live="polite">
          {#each days as day, i}
            <Slip
              i={i}
              day={weeks[day.time.getDay()]}
              today={day.time.getDate() === new Date().getDate()}
              lines={linesFor(day)}
            />
          {/each}
        </div>
      </div>
    {/key}
  {/if}

  <div style="margin-top: 1.25rem;">
    <DishDraw />
  </div>
</div>
