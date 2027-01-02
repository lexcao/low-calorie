<script>
  import { onMount, tick as nextTick } from 'svelte';
  import { resolveGapBudget, recommendGapCloser } from '../helper/gapCloser.mjs';
  import { loadProfile } from '../helper/targets.mjs';
  import { computeWeeklyBudget, setBank, FEAST_AMOUNTS } from '../helper/weeklyBudget.mjs';
  import { querystring } from 'svelte-spa-router';
  import TopBar from '../component/TopBar.svelte';
  import Icon from '../component/Icon.svelte';
  import { MEAL_SLOTS, formatDateKey, loadPlanFromStorage } from '../helper/planner.mjs';
  import { loadDishes, dishConflicts, drawDish } from '../helper/dishes.mjs';
  import { loadAvoid } from '../helper/avoid.mjs';
  import {
    RULE_TEXT, TAKEOUT_HOME_FOODS, loadLog, saveLog, dayEntries, summarizeEntries, resolveTarget, computeGap,
    findRepeatSourceDate, repeatPreviousDay, buildTrend, buildWeightTrend, getDayWeight, setDayWeight, addLogEntry, addCustomToLog, addDishToLog, removeLogEntry, changeServings, checkInFromPlan,
    exportLog, exportFileName, validateImport, mergeLogs, countLog, lastNDays, weekdayLabel, shiftDateKey, isDateKey,
  } from '../helper/log.mjs';
  import { movingAverage, weeklyAverageComparison, trendVerdict } from '../helper/weightTrendLine.mjs';
  import { estimateMaintenance, loadExcludedDates } from '../helper/adaptiveTdee.mjs';

  const todayKey = formatDateKey();
  let log = { version: 1, days: {}, weights: {} };
  let editingWeight = false, weightInput = '', weightError = '', weightField;
  let weightWindow = 7;
  let dishes = [], avoid = [], plan = { entries: [] };
  let selected = todayKey;
  let bankOpen = false, bankDate = '';
  $: weeklyBudget = (tick, log, selected, computeWeeklyBudget({ log, storage: typeof localStorage === 'undefined' ? null : localStorage, todayKey, anchorKey: selected, profile: typeof localStorage === 'undefined' ? {} : loadProfile(localStorage) }));
  $: flexibleDays = weeklyBudget.days.filter(d => !d.isPast);
  $: if (!flexibleDays.some(d => d.dateKey === bankDate)) bankDate = flexibleDays[0]?.dateKey || '';
  $: bankEntries = flexibleDays.filter(d => d.bank);
  function saveBank(amount) { if (!setBank(localStorage, bankDate, amount)) { error = '保存失败，请检查浏览器存储设置。'; return; } error = ''; tick++; }
  let repeatSlot = '';
  let tick = 0;
  let message = '', error = '';
  let deleting = '';
  let tab = 'takeout';
  let openEntry = '';
  let showAdd = false;
  let manual = { name: '', slot: 'lunch', calories: '', protein: '', carbs: '', fat: '', servings: 1 };
  let pending = null;
  let fileInput;

  const reloadContext = () => {
    dishes = loadDishes(localStorage);
    avoid = loadAvoid(localStorage);
    plan = loadPlanFromStorage(localStorage, todayKey);
    tick++;
  };
  onMount(() => {
    const date = new URLSearchParams($querystring || '').get('date');
    if (isDateKey(date)) selected = date;
    log = loadLog(localStorage); reloadContext();
  });

  function persist(next, okMessage) {
    if (!saveLog(localStorage, next)) { error = '保存失败，请检查浏览器存储设置。'; return false; }
    log = next; error = ''; if (okMessage) message = okMessage; tick++; return true;
  }

  $: repeatSourceDate = findRepeatSourceDate(log, selected);
  $: repeatSourceEntries = repeatSourceDate ? dayEntries(log, repeatSourceDate) : [];
  $: repeatSlots = MEAL_SLOTS.filter(s => repeatSourceEntries.some(e => e.slot === s.id));
  $: if (repeatSlot && !repeatSlots.some(s => s.id === repeatSlot)) repeatSlot = '';
  $: effectiveRepeatSlot = repeatSlots.some(s => s.id === repeatSlot) ? repeatSlot : '';
  $: repeatEntries = effectiveRepeatSlot ? repeatSourceEntries.filter(e => e.slot === effectiveRepeatSlot) : repeatSourceEntries;
  $: repeatDateLabel = repeatSourceDate === shiftDateKey(selected, -1) ? '昨日' : repeatSourceDate ? Number(repeatSourceDate.slice(5, 7)) + '/' + repeatSourceDate.slice(8) : '';
  $: repeatSlotLabel = repeatSlots.find(s => s.id === effectiveRepeatSlot)?.label || '';
  $: entries = dayEntries(log, selected);
  $: totals = summarizeEntries(entries);
  $: target = (tick, typeof localStorage !== 'undefined' ? resolveTarget(localStorage, selected, todayKey) : { hasTarget: false });
  $: gap = computeGap(totals, target);
  $: gapBudget = resolveGapBudget({ target, totals, weekly: weeklyBudget });
  $: gapCloser = recommendGapCloser({ ...gapBudget, hasTarget: target.hasTarget, dishes, avoid });
  $: trend = (tick, log, typeof localStorage !== 'undefined' ? buildTrend(localStorage, log, todayKey) : { days: [], metDays: 0, loggedDays: 0 });
  $: dayWeight = getDayWeight(log, selected);
  $: weightTrend = (tick, log, weightWindow, typeof localStorage !== 'undefined' ? buildWeightTrend(localStorage, log, todayKey, weightWindow) : { points: [], startWeight: null, latestWeight: null, changeText: null, avgCalories: null, loggedDays: 0, metDays: 0 });
  $: weightChart = makeWeightChart(weightTrend.points, weightWindow, log.weights);
  $: weightMaSegments = makeMaSegments(weightChart);
  $: hasWeightMa = weightMaSegments.some(seg => seg.length > 1);
  $: weeklyCmp = (tick, log, weeklyAverageComparison(log.weights || {}, todayKey));
  $: calibReady = (tick, log, typeof localStorage !== 'undefined' && estimateMaintenance(log, { todayKey, excluded: loadExcludedDates(localStorage), profile: loadProfile(localStorage) }).sufficient);
  $: days7 = lastNDays(todayKey);
  $: planLogged = new Set(entries.map(e => e.planEntryId).filter(Boolean));
  $: planPending = selected === todayKey ? (plan.entries || []).filter(e => !planLogged.has(e.id)).length : 0;
  $: libraryBlocked = dishes.filter(d => dishConflicts(d, avoid).length).length;
  $: groups = MEAL_SLOTS.map(s => ({ ...s, items: entries.filter(e => e.slot === s.id) })).filter(g => g.items.length);
  $: savedCount = countLog(log);
  $: calPct = gap ? Math.min(100, Math.round((totals.calories / Math.max(1, gap.calories.target)) * 100)) : 0;
  $: proPct = gap ? Math.min(100, Math.round((totals.protein / Math.max(1, gap.protein.target)) * 100)) : 0;

  function oneClick() {
    if (selected !== todayKey) { error = '一键打卡只用于今天的今日搭配。'; return; }
    const fresh = loadPlanFromStorage(localStorage, todayKey); plan = fresh;
    if (!fresh.entries.length) { message = ''; error = '今日搭配还是空的，先去今日搭配安排，或在右侧手动添加。'; return; }
    const r = checkInFromPlan(log, fresh, todayKey);
    if (!r.added && r.skipped) { persist(log, '今日搭配的 ' + r.skipped + ' 项都已打卡，没有重复计入。'); return; }
    persist(r.log, '已打卡 ' + r.added + ' 项' + (r.skipped ? '，跳过 ' + r.skipped + ' 项已记录的' : '') + '。');
  }
  function repeat() {
    const r = repeatPreviousDay(log, selected, effectiveRepeatSlot);
    if (!r.sourceDate || !r.total) { error = '没有可复记的来源记录。'; return; }
    if (r.failed && !r.added) { error = '复记失败：有 ' + r.failed + ' 条来源记录无法处理，新增 0 条，跳过 ' + r.skipped + ' 条。'; return; }
    const source = r.sourceDate === shiftDateKey(selected, -1) ? '昨日' : Number(r.sourceDate.slice(5, 7)) + '/' + r.sourceDate.slice(8);
    const feedback = !r.added && !r.failed
      ? '已复记过，新增 0 条，跳过 ' + r.skipped + ' 条。'
      : '已从' + (source === '昨日' ? source : ' ' + source + ' ') + '复记 ' + r.added + ' 条，跳过 ' + r.skipped + ' 条' + (r.skipped ? '已复记的' : '') + '。';
    if (persist(r.log, feedback) && r.failed) error = '另有 ' + r.failed + ' 条来源记录无法处理。';
  }
  function addGapSuggestion(suggestion, slot) {
    let next = log;
    for (const entry of suggestion.entries) {
      const result = addLogEntry(next, selected, entry, slot, entry.servings);
      if (!result.ok) { error = result.error; return; }
      next = result.log;
    }
    persist(next, '已把 ' + suggestion.label + ' 记入' + (slot === 'dinner' ? '晚餐' : '加餐') + '。');
  }
  function addFood(food) { const r = addLogEntry(log, selected, food, food.defaultSlot, 1); if (r.ok) persist(r.log, '已记录 ' + food.name + '。'); else error = r.error; }
  function addDish(d) { const r = addDishToLog(log, selected, d, d.category === '早餐' ? 'breakfast' : d.category === '加餐' ? 'snack' : 'lunch', loadAvoid(localStorage)); if (r.ok) persist(r.log, '已记录 ' + d.name + '。'); else error = r.error; }
  function addManual() { const r = addCustomToLog(log, selected, manual); if (!r.ok) { error = r.error; return; } if (persist(r.log, '已记录 ' + r.entry.name + '。')) manual = { name: '', slot: manual.slot, calories: '', protein: '', carbs: '', fat: '', servings: 1 }; }
  function remove(id) { if (deleting !== id) { deleting = id; return; } if (persist(removeLogEntry(log, selected, id), '已删除这条记录。')) deleting = ''; }
  function portion(id, delta) { persist(changeServings(log, selected, id, delta)); }
  function pick(dateKey) { if (selected !== dateKey) { repeatSlot = ''; editingWeight = false; weightError = ''; } selected = dateKey; message = ''; error = ''; deleting = ''; }

  async function editWeight() {
    weightInput = dayWeight === null ? '' : dayWeight.toFixed(1);
    weightError = ''; editingWeight = true;
    await nextTick(); weightField?.focus();
  }
  function saveWeight(value = weightInput) {
    const result = setDayWeight(log, selected, value);
    if (!result.ok) { weightError = result.error; return; }
    if (persist(result.log)) { editingWeight = false; weightError = ''; }
    else weightError = '保存失败，请检查浏览器存储设置。';
  }
  function makeWeightChart(points, n, weights) {
    if (!points.length) return [];
    // 均线会读取窗口之前的记录，可能落在窗口内原始体重范围之外，纵轴范围一并纳入均线值
    const averages = points.map(p => movingAverage(weights || {}, p.dateKey));
    const values = points.map(p => p.weight).concat(averages.filter(a => a !== null)), min = Math.min(...values), max = Math.max(...values);
    const padding = Math.max((max - min) * 0.2, 0.5);
    const dates = lastNDays(todayKey, n);
    const yOf = v => 20 + (max + padding - v) / (max - min + 2 * padding) * 110;
    return points.map(p => {
      const average = averages[points.indexOf(p)];
      return { ...p, x: 35 + dates.indexOf(p.dateKey) * 450 / (n - 1), y: yOf(p.weight), average, ay: average === null ? null : yOf(average) };
    });
  }
  // 数值标签放在原始点与均线中较高者的上方，避免压在均线上
  const labelY = p => Math.min(p.y, p.ay ?? p.y) - 8;
  // 均线按有记录日期顺序连接；窗口内记录不足 2 条的点断开
  function makeMaSegments(chart) {
    const segments = [];
    let current = [];
    for (const p of chart) {
      if (p.average === null) { if (current.length) segments.push(current); current = []; }
      else current.push(p);
    }
    if (current.length) segments.push(current);
    return segments;
  }

  function download() {
    const blob = new Blob([exportLog(log)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = exportFileName(todayKey); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    message = '已导出 ' + savedCount.days + ' 天、' + savedCount.entries + ' 条打卡记录。'; error = '';
  }
  async function onFile(event) {
    const file = event.target.files && event.target.files[0];
    pending = null; message = '';
    if (!file) return;
    let text = '';
    try { text = await file.text(); } catch { error = '恢复失败：无法读取文件。已有记录未改动。'; event.target.value = ''; return; }
    const r = validateImport(text);
    event.target.value = '';
    if (!r.ok) { error = r.error; return; }
    error = '';
    if (savedCount.entries > 0 || Object.keys(log.weights || {}).length > 0) { pending = { log: r.log, counts: r.counts, name: file.name }; message = ''; return; }
    persist(r.log, '已恢复 ' + r.counts.days + ' 天、' + r.counts.entries + ' 条打卡记录。');
  }
  function applyPending(mode) {
    if (!pending) return;
    if (mode === 'merge') { const m = mergeLogs(log, pending.log); persist(m.log, '已合并 ' + m.added + ' 条记录' + (m.skipped ? '，跳过 ' + m.skipped + ' 条已有的' : '') + '。'); }
    else persist(pending.log, '已用文件替换，现有 ' + pending.counts.days + ' 天、' + pending.counts.entries + ' 条打卡记录。');
    pending = null;
  }

  const W = 520, H = 190, L = 16, R = 16, T = 24, B = 38;
  function chart(days, key, targetKey) {
    const values = days.flatMap(d => [d.totals[key], d.target.hasTarget ? d.target[targetKey] : 0]);
    const max = Math.max(1, ...values) * 1.18;
    const iw = (W - L - R) / Math.max(1, days.length);
    const y = v => T + (H - T - B) * (1 - v / max);
    return {
      max, iw, y,
      bars: days.map((d, i) => ({
        d,
        x: L + iw * i + iw * 0.24,
        w: iw * 0.52,
        y: y(d.totals[key]),
        h: y(0) - y(d.totals[key]),
        cx: L + iw * i + iw / 2,
      })),
    };
  }
  $: calChart = chart(trend.days, 'calories', 'calories');
  $: proChart = chart(trend.days, 'protein', 'protein');
  function targetSegments(c, key) {
    const segs = [];
    c.bars.forEach((b, i) => {
      if (b.d.target.hasTarget) segs.push({ x1: L + c.iw * i + 4, x2: L + c.iw * (i + 1) - 4, y: c.y(b.d.target[key]), v: b.d.target[key] });
    });
    return segs;
  }
  const fmtDay = k => k.slice(5).replace('-', '/');
  const statusMark = { met: '✓', miss: '✕', empty: '·', 'no-target': '?' };
  const slotIcon = { breakfast: "sunrise", lunch: "sun", dinner: "moon", snack: "apple" };
</script>

<main class="workbench">
  <TopBar title="饮食打卡" sideHref="/#/plan" sideLabel="今日搭配" />

  <div class="page-head">
    <div>
      <h2 class="page-title">饮食打卡与趋势复盘</h2>
    </div>
  </div>

  <div class="log-grid">
    <!-- Left Column: Daily Gap Ledger + Entries -->
    <section class="panel" aria-labelledby="day-title">
      <div class="panel-head">
        <h3 id="day-title" class="with-ico"><Icon name="calendar" size={17} />{selected === todayKey ? '今天' : selected} · {weekdayLabel(selected)}{#if selected !== todayKey}<button type="button" class="day-back" on:click={() => pick(todayKey)}>回到今天</button>{/if}</h3>
        {#if target.hasTarget}
          <span class="target-meta nums">目标 {target.calories} kcal · 蛋白 {target.protein}g（{target.source}）</span>
        {/if}
      </div>

      <div class="gaps" data-testid="gaps">
        {#if gap}
          <div class="gap-box" class:is-warn={gap.calories.over}>
            <div class="gap-top">
              <span class="gap-label">热量</span>
              <span class="gap-ratio nums">实际 {totals.calories} / 目标 {gap.calories.target} kcal</span>
            </div>
            <strong class="gap-num nums" class:over={gap.calories.over} data-testid="cal-gap">{gap.calories.text}</strong>
            <div class="meter"><span class="meter-cal" class:is-over={gap.calories.over} style="width:{calPct}%"></span></div>
          </div>

          <p class="protein-line nums" class:short={!gap.protein.met}>
            蛋白质<span data-testid="pro-gap">{gap.protein.text}</span><span class="protein-ratio">实际 {totals.protein} / 目标 {gap.protein.target} g</span>
          </p>
        {:else}
          <div class="no-target" data-testid="no-target">
            <p class="no-target-sum nums">已记录 {totals.calories} kcal · 蛋白质 {totals.protein} g</p>
            <p class="no-target-hint">设定目标后可看缺口。<a href="/#/targets">去设置</a></p>
          </div>
        {/if}
      </div>

      {#if selected === todayKey}
        <div class="oneclick">
          <button type="button" class="btn btn-accent" on:click={oneClick}><Icon name="clipboard" size={17} />从今日搭配一键打卡</button>
        </div>
      {/if}

      {#if selected === todayKey && gapCloser.visible}
        <details class="fold gap-closer" data-testid="gap-closer">
          <summary>补蛋白救场（还差 {gapBudget.proteinGap}g · 余 {Math.max(0, gapBudget.remainingKcal)} kcal）</summary>
          {#if gapBudget.dynamic}<p>{gapBudget.note}</p>{/if}
          {#if gapBudget.remainingKcal <= 0}
            <p>今日热量已用完，不再推荐加餐</p>
          {:else}
            {#if !gapCloser.canCloseGap}<p>当前剩余热量下最多约可补 {gapCloser.maxAchievableProtein}g 蛋白</p>{/if}
            {#each gapCloser.suggestions as suggestion (suggestion.id)}
              <div class="gap-suggestion">
                <span>{suggestion.label} · 蛋白 {suggestion.protein}g · {suggestion.calories} kcal</span>
                <span class="gap-log"><button type="button" on:click={() => addGapSuggestion(suggestion, 'dinner')}>记入晚餐</button><button type="button" on:click={() => addGapSuggestion(suggestion, 'snack')}>记入加餐</button></span>
              </div>
            {/each}
            {#if !gapCloser.suggestions.length}<p>按当前忌口没有合适的补蛋白食物</p>{/if}
          {/if}
        </details>
      {/if}

      <div class="weight-entry">
        {#if editingWeight}
          <form on:submit|preventDefault={() => saveWeight()}>
            <label for="day-weight">体重</label>
            <input id="day-weight" bind:this={weightField} bind:value={weightInput} inputmode="decimal" autocomplete="off" aria-describedby={weightError ? 'weight-error' : undefined} on:keydown={(event) => { if (event.key === 'Escape') { editingWeight = false; weightError = ''; } }} />
            <span>kg</span>
            {#if dayWeight !== null}<button type="button" on:click={() => saveWeight('')}>清空</button>{/if}
          </form>
          {#if weightError}<p id="weight-error" role="alert">{weightError}</p>{/if}
        {:else}
          <button type="button" on:click={editWeight}>{dayWeight === null ? '记录体重' : '体重 ' + dayWeight.toFixed(1) + ' kg'}</button>
        {/if}
      </div>

      {#if repeatSourceDate}
        <div class="repeat-action">
          <button type="button" on:click={repeat}>复记{repeatDateLabel === '昨日' ? '' : ' '}{repeatDateLabel}{repeatSlotLabel && repeatDateLabel !== '昨日' ? ' ' : ''}{repeatSlotLabel}（{repeatEntries.length} 项）</button>
          <select value={effectiveRepeatSlot} on:change={(event) => repeatSlot = event.currentTarget.value} aria-label="复记餐次">
            <option value="">全天</option>
            {#each repeatSlots as slot}<option value={slot.id}>{slot.label}</option>{/each}
          </select>
        </div>
      {/if}
      <p class="feedback" class:has-msg={!!message} aria-live="polite">{message}</p>
      {#if error}<p class="banner banner-warn" role="alert" style="margin-top: 0.65rem;">{error}</p>{/if}

      {#if entries.length}
        <h4 class="entries-title">已记录</h4>
      {/if}

      {#if !entries.length}

      {/if}

      <ul class="entries" data-testid="entries">
        {#each groups as g}
          <li class="slot-sep"><Icon name={slotIcon[g.id]} size={15} />{g.label}</li>
          {#each g.items as e (e.id)}
            <li class="entry-row" class:is-open={openEntry === e.id}>
              <button type="button" class="entry-trigger" aria-expanded={openEntry === e.id} aria-label={(openEntry === e.id ? '收起 ' : '调整 ') + e.name} on:click={() => { openEntry = openEntry === e.id ? '' : e.id; deleting = ''; }}>
                <strong>{e.name}</strong>
                {#if e.servings !== 1}<span class="servings nums">×{e.servings}</span>{/if}
                <span class="entry-kcal nums">{Math.round(e.calories * e.servings)} kcal</span>
              </button>
              {#if openEntry === e.id}
                <div class="entry-ctrl">
                  <span class="entry-sub">{e.portion} · 蛋白 {Math.round(e.protein * e.servings * 10) / 10}g</span>
                  <button type="button" class="step-btn" aria-label={'减少 ' + e.name + ' 份数'} on:click={() => portion(e.id, -0.5)}><Icon name="minus" size={14} /></button>
                  <span class="servings nums">×{e.servings}</span>
                  <button type="button" class="step-btn" aria-label={'增加 ' + e.name + ' 份数'} on:click={() => portion(e.id, 0.5)}><Icon name="plus" size={14} /></button>
                  <button type="button" class="btn btn-sm" class:delete-confirm={deleting === e.id} class:btn-ghost={deleting !== e.id} on:click={() => remove(e.id)}><Icon name="trash" size={14} />{deleting === e.id ? '确认删除' : '删除'}</button>
                  {#if deleting === e.id}<button type="button" class="btn btn-ghost btn-sm" on:click={() => deleting = ''}>取消</button>{/if}
                </div>
              {/if}
            </li>
          {/each}
        {/each}
      </ul>
    </section>

    <section class="weekly-budget" aria-label="本周热量预算">
      <p>本周热量预算 · {weeklyBudget.weekDays[0]?.slice(5).replace('-', '/')}–{weeklyBudget.weekDays[6]?.slice(5).replace('-', '/')}</p>
      <p>本周总预算 <span class="nowrap">{weeklyBudget.weeklyBudget} kcal</span> · 已摄入 <span class="nowrap">{weeklyBudget.consumed} kcal</span> · {weeklyBudget.remaining < 0 ? '超出 ' + Math.abs(weeklyBudget.remaining) : '剩余 ' + weeklyBudget.remaining} kcal</p>
      {#if weeklyBudget.remainingDays}
        <p>余下 {weeklyBudget.remainingDays} 天{weeklyBudget.days.some(d => d.isToday) ? '（含今天）' : ''}，日均建议约 <span class="nowrap">{weeklyBudget.suggestedDaily} kcal</span>{weeklyBudget.todaySuggestion !== null && weeklyBudget.todaySuggestion !== weeklyBudget.suggestedDaily ? ' · 今天建议约 ' + weeklyBudget.todaySuggestion + ' kcal' : ''}。</p>
      {/if}
      {#if bankEntries.length}<p>{bankEntries.map(d => (d.isToday ? '今天' : d.weekday) + '已预留 +' + d.bank + ' kcal').join(' · ')}</p>{/if}
      {#if weeklyBudget.hitFloor}<p>已按安全下限 <span class="nowrap">{weeklyBudget.floorKcal} kcal</span> 托底，不必过度节食，<span class="nowrap">下周慢慢拉平即可。</span></p>{/if}
      {#if weeklyBudget.usingDefaultTarget}<p>未设置热量目标，暂按默认 <span class="nowrap">1500 kcal</span> 计 · <a href="/#/targets">去设置</a></p>{/if}
      {#if flexibleDays.length}
        <button type="button" aria-expanded={bankOpen} on:click={() => bankOpen = !bankOpen}>聚餐预存</button>
        {#if bankOpen}
          <div class="bank-options">
            <select bind:value={bankDate} aria-label="聚餐日期">{#each flexibleDays as d}<option value={d.dateKey}>{d.isToday ? '今天' : d.weekday} {d.dateKey.slice(5).replace('-', '/')}</option>{/each}</select>
            {#each FEAST_AMOUNTS as amount}<button type="button" class:chosen={weeklyBudget.days.find(d => d.dateKey === bankDate)?.bank === amount} on:click={() => saveBank(amount)}>+{amount}</button>{/each}
            <button type="button" on:click={() => saveBank('clear')}>清除</button>
          </div>
        {/if}
      {/if}
    </section>

    <!-- Right Column: Quick Manual Add, folded until asked -->
    <details class="fold add-fold" bind:open={showAdd}>
    <summary class="fold-sum">添加食物{selected === todayKey ? '' : '（' + fmtDay(selected) + '）'}</summary>
    <section class="panel" aria-labelledby="add-title">
      <div class="panel-head">
        <h3 id="add-title" class="sr-only">手动添加</h3>
      </div>

      <div class="seg-tabs add-tabs" role="tablist" aria-label="添加方式">
        <button type="button" role="tab" class="seg-tab" aria-selected={tab === 'takeout'} on:click={() => tab = 'takeout'}><Icon name="soup" size={15} />常见外食与家常菜</button>
        <button type="button" role="tab" class="seg-tab" aria-selected={tab === 'library'} on:click={() => tab = 'library'}><Icon name="book" size={15} />我的菜品库</button>
        <button type="button" role="tab" class="seg-tab" aria-selected={tab === 'manual'} on:click={() => tab = 'manual'}><Icon name="pencil" size={15} />手填</button>
      </div>

      {#if tab === 'takeout'}
        <ul class="food-list">
          {#each TAKEOUT_HOME_FOODS as f}
            <li class="food-row">
              <button type="button" class="food-pick" on:click={() => addFood(f)} aria-label={'记录 ' + f.name}>
                <strong>{f.name}</strong>
                <span class="nums food-kcal">{f.calories} kcal</span>
                <Icon name="plus" size={15} />
              </button>
            </li>
          {/each}
        </ul>
      {:else if tab === 'library'}
        <div class="lib-bar">
          <span>我的菜品库</span>
          <a href="/#/library">管理菜品库</a>
        </div>
        {#if !dishes.length || libraryBlocked === dishes.length}
          <p class="empty-entries">{drawDish(dishes, avoid).error} <a href="/#/library">前往菜品库</a></p>
        {/if}
        <ul class="food-list">
          {#each dishes as d}
            <li class="food-row">
              <button type="button" class="food-pick" disabled={dishConflicts(d, avoid).length > 0} on:click={() => addDish(d)} aria-label={'记录 ' + d.name}>
                <strong>{d.name}</strong>
                {#if dishConflicts(d, avoid).length}<span class="conflict-txt">含忌口：{dishConflicts(d, avoid).join('、')}</span>{/if}
                <span class="nums food-kcal">{d.calories} kcal</span>
                <Icon name="plus" size={15} />
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <form class="manual-form" on:submit|preventDefault={addManual}>
          <div class="manual-grid">
            <label class="field span2">
              <span>名称</span>
              <input class="field-input" bind:value={manual.name} maxlength="32" placeholder="例如 楼下牛肉粉" />
            </label>
            <label class="field">
              <span>餐次</span>
              <select class="field-select" bind:value={manual.slot}>
                {#each MEAL_SLOTS as s}<option value={s.id}>{s.label}</option>{/each}
              </select>
            </label>
            <label class="field">
              <span>份数</span>
              <input class="field-input nums" type="number" bind:value={manual.servings} min="0.5" max="20" step="0.5" />
            </label>
            <label class="field">
              <span>热量 kcal</span>
              <input class="field-input nums" type="number" bind:value={manual.calories} min="1" max="5000" />
            </label>
            <label class="field">
              <span>蛋白质 g</span>
              <input class="field-input nums" type="number" bind:value={manual.protein} min="0" max="500" step="any" />
            </label>
            <label class="field">
              <span>碳水 g</span>
              <input class="field-input nums" type="number" bind:value={manual.carbs} min="0" max="500" step="any" />
            </label>
            <label class="field">
              <span>脂肪 g</span>
              <input class="field-input nums" type="number" bind:value={manual.fat} min="0" max="500" step="any" />
            </label>
          </div>
          <button type="submit" class="btn btn-ink">添加记录</button>
        </form>
      {/if}
    </section>
    </details>
  </div>

  <!-- Full-width 7-Day Trend Review -->
  <details class="fold trend-fold">
  <summary class="fold-sum nums" data-testid="trend-summary"><Icon name="chart" size={15} />近 7 天 · 记录 {trend.loggedDays} 天，达标 {trend.metDays} 天</summary>
  <section class="panel trend-panel" aria-labelledby="trend-title">
    <div class="panel-head">
      <h3 id="trend-title" class="sr-only">近 7 天达标复盘</h3>
      <div class="legend">
        <span><i class="sw bar-met"></i>达标</span>
        <span><i class="sw bar-miss"></i>未达标</span>
        <span><i class="sw bar-empty"></i>未记录/无目标</span>
        <span><i class="sw line"></i>目标线</span>
      </div>
    </div>

    <ol class="calendar" data-testid="calendar">
      {#each trend.days as d}
        <li class={'cal-day status-' + d.status}>
          <button
            type="button"
            class:is-selected={selected === d.dateKey}
            on:click={() => pick(d.dateKey)}
            aria-label={d.dateKey + ' ' + d.weekday + ' ' + d.label}
          >
            <span class="wd">{d.weekday}</span>
            <span class="dt nums">{fmtDay(d.dateKey)}</span>
            <span class="mark" aria-hidden="true">{statusMark[d.status]}</span>
            <span class="st">{d.label}</span>
          </button>
        </li>
      {/each}
    </ol>

    <div class="charts-grid">
      <div class="chart-card">
        <h4>热量趋势（kcal）</h4>
        <div class="chart-wrap">
          <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label="近 7 天实际热量与热量目标" data-testid="chart-cal">
            <line x1={L} x2={W - R} y1={calChart.y(0)} y2={calChart.y(0)} class="axis" />
            {#each calChart.bars as b}
              <rect x={b.x} y={b.y} width={b.w} height={Math.max(0, b.h)} rx="2" class={'bar status-' + b.d.status} />
              {#if b.d.entries.length}<text x={b.cx} y={b.y - 6} class="val">{b.d.totals.calories}</text>{/if}
              <text x={b.cx} y={H - 20} class="lbl">{fmtDay(b.d.dateKey)}</text>
              <text x={b.cx} y={H - 5} class="lbl st">{statusMark[b.d.status]} {b.d.label}</text>
            {/each}
            {#each targetSegments(calChart, 'calories') as s}
              <line x1={s.x1} x2={s.x2} y1={s.y} y2={s.y} class="target-line" />
            {/each}
          </svg>
        </div>
      </div>

      <div class="chart-card">
        <h4>蛋白质趋势（g）</h4>
        <div class="chart-wrap">
          <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label="近 7 天实际蛋白质与蛋白质目标" data-testid="chart-pro">
            <line x1={L} x2={W - R} y1={proChart.y(0)} y2={proChart.y(0)} class="axis" />
            {#each proChart.bars as b}
              <rect x={b.x} y={b.y} width={b.w} height={Math.max(0, b.h)} rx="2" class={'bar protein status-' + b.d.status} />
              {#if b.d.entries.length}<text x={b.cx} y={b.y - 6} class="val">{b.d.totals.protein}</text>{/if}
              <text x={b.cx} y={H - 20} class="lbl">{fmtDay(b.d.dateKey)}</text>
              <text x={b.cx} y={H - 5} class="lbl st">{statusMark[b.d.status]} {b.d.label}</text>
            {/each}
            {#each targetSegments(proChart, 'protein') as s}
              <line x1={s.x1} x2={s.x2} y1={s.y} y2={s.y} class="target-line" />
            {/each}
          </svg>
        </div>
      </div>
    </div>

    <section class="weight-trend" aria-label="体重与热量趋势">
      <h4>体重与热量</h4>
      <div class="weight-tabs" aria-label="趋势时间范围">
        {#each [7, 30] as n}<button type="button" class:active={weightWindow === n} aria-pressed={weightWindow === n} on:click={() => weightWindow = n}>近 {n} 天</button>{/each}
      </div>
      {#if weightChart.length}
        {#if hasWeightMa}
          <div class="weight-legend" aria-hidden="true"><span><i class="lg-daily"></i>每日体重</span><span><i class="lg-ma"></i>7 日均线</span></div>
        {/if}
        <svg viewBox="0 0 520 165" role="img" aria-label={'近 ' + weightWindow + ' 天体重趋势' + (hasWeightMa ? '与 7 日均线' : '')}>
          {#if weightChart.length > 1}<polyline points={weightChart.map(p => p.x + ',' + p.y).join(' ')} class="weight-line" class:faded={hasWeightMa} />{/if}
          {#each weightChart as point, i}
            <circle cx={point.x} cy={point.y} r={hasWeightMa ? 2.5 : 3} class="weight-dot" class:faded={hasWeightMa} />
            {#if i === 0 || (i === weightChart.length - 1 && point.x - weightChart[0].x > 45)}<text x={point.x} y={labelY(point)} class="val" class:faded={hasWeightMa}>{point.weight.toFixed(1)}</text>{/if}
          {/each}
          {#each weightMaSegments as seg}
            {#if seg.length > 1}<polyline points={seg.map(p => p.x + ',' + p.ay).join(' ')} class="weight-ma-line" />{/if}
          {/each}
          <text x="35" y="157" class="lbl" text-anchor="start">{fmtDay(lastNDays(todayKey, weightWindow)[0])}</text>
          <text x="485" y="157" class="lbl" text-anchor="end">{fmtDay(todayKey)}</text>
        </svg>
      {:else}<p class="weight-hint">这个时间范围还没有体重记录。</p>{/if}
      <div class="weight-summary nums">
        <p>体重变化：{weightTrend.changeText === null ? (weightTrend.startWeight === null ? '暂无记录' : '再记录一次即可查看变化') : weightTrend.startWeight.toFixed(1) + ' → ' + weightTrend.latestWeight.toFixed(1) + ' kg（' + weightTrend.changeText + '）'}</p>
        <p>同期日均热量：{weightTrend.avgCalories === null ? '暂无饮食记录' : weightTrend.avgCalories + ' kcal'}</p>
        <p>达标 {weightTrend.metDays} 天 / 记录 {weightTrend.loggedDays} 天</p>
        {#if Object.keys(log.weights || {}).length}
          <p class="weight-weekly" data-testid="weight-weekly">{#if weeklyCmp.insufficient}每段至少记录 2 次后显示周均对比{:else}近 7 天平均 {weeklyCmp.recentAverage.toFixed(1)} kg · 前 7 天平均 {weeklyCmp.previousAverage.toFixed(1)} kg · {trendVerdict(weeklyCmp.diff)}{/if}<span class="weight-note">单日体重受水分影响，看均线更准。</span></p>
        {/if}
        {#if calibReady}<p class="calib-link"><a href="/#/targets">数据已足够，去目标页校准维持热量 →</a></p>{/if}
      </div>
    </section>

    <details class="table-more">
      <summary>按日期查看明细表</summary>
    <div class="table-wrap">
      <table class="ledger-table nums">
        <thead>
          <tr><th>日期</th><th>热量（kcal）</th><th>蛋白质（g）</th><th>状态</th></tr>
        </thead>
        <tbody>
          {#each trend.days as d}
            <tr class:is-row-selected={selected === d.dateKey}>
              <td>{fmtDay(d.dateKey)} {d.weekday}</td>
              <td>{d.entries.length ? d.totals.calories : '—'}{d.target.hasTarget ? ' / ' + d.target.calories : ''}</td>
              <td>{d.entries.length ? d.totals.protein : '—'}{d.target.hasTarget ? ' / ' + d.target.protein : ''}</td>
              <td class={'st-' + d.status}>{statusMark[d.status]} {d.label}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    </details>

    <details class="quiet-details"><summary>达标规则</summary><p class="rule-foot" data-testid="rule">{RULE_TEXT} 过去日期若曾保存当日预算则沿用当日预算，否则沿用当前目标。</p></details>
  </section>
  </details>

  <!-- Backup / Restore Footer Bar -->
  <details class="io-panel quiet-details">
    <summary>导出与恢复</summary>
    <div class="io-row">
      <div>
        <p class="io-sub nums">包含饮食打卡与体重记录（当前 {savedCount.days} 天 · {savedCount.entries} 条），不含目标与菜品库。</p>
      </div>
      <div class="io-actions">
        <button type="button" class="btn btn-sm" on:click={download}><Icon name="download" size={15} />导出 JSON</button>
        <label class="btn btn-ghost btn-sm file-btn">
          <Icon name="upload" size={15} /><span>从 JSON 恢复</span>
          <input bind:this={fileInput} class="sr-only" type="file" accept="application/json,.json" on:change={onFile} />
        </label>
      </div>
    </div>
    {#if pending}
      <div class="banner banner-ok" role="alertdialog" aria-label="选择恢复方式" style="margin-top: 0.85rem;">
        <p style="margin: 0 0 0.6rem;">
          文件「{pending.name}」校验通过（{pending.counts.days} 天 · {pending.counts.entries} 条）。当前已有 {savedCount.days} 天 · {savedCount.entries} 条，请选择恢复方式：
        </p>
        <div class="io-actions">
          <button type="button" class="btn btn-ink btn-sm" on:click={() => applyPending('merge')}>合并到现有记录</button>
          <button type="button" class="btn btn-sm" on:click={() => applyPending('replace')}>替换现有记录</button>
          <button type="button" class="btn btn-ghost btn-sm" on:click={() => pending = null}>取消</button>
        </div>
      </div>
    {/if}
  </details>
</main>

<style>
  .weekly-budget { margin-top: 1.3rem; color: var(--ink-muted); font-size: 0.84rem; line-height: 1.55; }
  .weekly-budget p { margin: 0.25rem 0; }
  .weekly-budget a { color: inherit; }
  .weekly-budget button, .weekly-budget select { border: 0; background: transparent; color: inherit; font: inherit; padding: 0.3rem 0; cursor: pointer; }
  .weekly-budget button:hover, .weekly-budget select:hover { color: var(--ink); }
  .weekly-budget .chosen { text-decoration: underline; text-underline-offset: 4px; }
  .bank-options { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.8rem; }
  .nowrap { white-space: nowrap; }

  .gap-closer { margin-top: 0.5rem; min-width: 0; }
  .gap-closer p, .gap-suggestion { margin: 0.25rem 0; color: var(--ink-muted); font-size: 0.84rem; line-height: 1.5; overflow-wrap: anywhere; }
  .gap-suggestion { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 0.7rem; }
  .gap-log { display: inline-flex; gap: 0.7rem; white-space: nowrap; }
  .gap-suggestion button { border: 0; background: transparent; color: var(--ink-muted); font: inherit; padding: 0.3rem 0; cursor: pointer; }
  .gap-suggestion button:hover { color: var(--ink); }
  .gap-suggestion button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
  .weight-entry { margin-top: 0.7rem; color: var(--ink-muted); font-size: 0.84rem; }
  .weight-entry form { display: flex; align-items: baseline; gap: 0.4rem; }
  .weight-entry button, .weight-tabs button { padding: 0.3rem 0; border: 0; background: transparent; color: var(--ink-muted); font: inherit; cursor: pointer; }
  .weight-entry button:hover, .weight-tabs button:hover, .weight-tabs button.active { color: var(--ink); }
  .weight-entry input { width: 4.5rem; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: var(--ink); font: inherit; }
  .weight-entry p { margin: 0.2rem 0 0; color: var(--stamp); }
  .weight-trend { margin-top: 2rem; }
  .weight-trend h4 { margin: 0; font-size: 0.95rem; }
  .weight-tabs { display: flex; gap: 1rem; margin: 0.4rem 0; font-size: 0.84rem; }
  .weight-tabs button.active { text-decoration: underline; text-underline-offset: 5px; }
  .weight-trend svg { display: block; width: 100%; max-width: 36rem; height: auto; }
  .weight-trend svg .lbl { fill: var(--ink-muted); font-size: 11px; }
  .weight-line { fill: none; stroke: var(--accent); stroke-width: 2; }
  .weight-dot { fill: var(--accent); }
  .weight-line.faded { stroke-width: 1.25; opacity: 0.32; }
  .weight-dot.faded { opacity: 0.38; }
  .val.faded { fill: var(--ink-muted); font-weight: 400; }
  .weight-ma-line { fill: none; stroke: var(--accent); stroke-width: 2.75; stroke-linecap: round; stroke-linejoin: round; }
  .weight-legend { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; margin: 0.2rem 0 0; color: var(--ink-muted); font-size: 0.78rem; }
  .weight-legend span { display: inline-flex; align-items: center; gap: 0.35rem; }
  .weight-legend i { display: inline-block; width: 1.1rem; border-top: 2px solid var(--accent); }
  .weight-legend .lg-daily { border-top-width: 1.25px; opacity: 0.4; }
  .weight-legend .lg-ma { border-top-width: 2.75px; }
  .weight-weekly { flex-basis: 100%; color: var(--ink-soft); }
  .weight-note { display: block; margin-top: 0.1rem; color: var(--ink-muted); font-size: 0.78rem; }
  .calib-link { flex-basis: 100%; margin: 0.35rem 0 0; font-size: 0.84rem; }
  .calib-link a { color: var(--accent-ink); text-decoration: underline; text-underline-offset: 3px; }
  .weight-hint, .weight-summary { color: var(--ink-muted); font-size: 0.84rem; }
  .weight-summary { display: flex; flex-wrap: wrap; gap: 0.2rem 1.5rem; }
  .weight-summary p { margin: 0.25rem 0; }
  .date-strip {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .date-btn {
    min-height: 2rem;
    padding: 0.2rem 0.55rem;
    border: 0;
    border-radius: 2px;
    background: transparent;
    color: var(--ink-soft);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
  }

  .date-btn:hover { color: var(--ink); }
  .date-btn.is-active { background: var(--ink); color: var(--paper); }

  .log-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    align-items: start;
  }

  @media (min-width: 900px) {
    .log-grid {
      grid-template-columns: 1.2fr 0.95fr;
    }
  }

  .target-meta {
    font-size: 0.78rem;
    color: var(--ink-muted);
  }

  .gaps {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  @media (max-width: 600px) {
    .date-strip { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); width: 100%; }
    .date-btn { padding: 0.2rem 0.1rem; font-size: 0.72rem; text-align: center; }
  }
  @media (max-width: 520px) {
    .gaps { grid-template-columns: 1fr; }
  }

  .gap-box {
    padding: 0.85rem 0.95rem;
    border: 1px solid var(--line);
    border-left: 3px solid var(--accent);
    border-radius: var(--radius);
    background: var(--paper);
    min-width: 0;
  }

  .gap-box.is-warn { border-left-color: var(--stamp); }
  .gap-box.is-short { border-left-color: var(--indigo); }

  .gap-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .gap-label { font-size: 0.78rem; font-weight: 700; color: var(--ink-muted); }
  .gap-ratio { font-size: 0.78rem; color: var(--ink-soft); }

  .gap-num {
    display: block;
    margin: 0.25rem 0 0.5rem;
    font-size: 1.35rem;
    line-height: 1.15;
    color: var(--accent-ink);
  }

  .gap-num.over { color: var(--stamp); }
  .gap-num.short { color: var(--indigo); }

  .meter {
    height: 4px;
    background: var(--track);
    border-radius: 2px;
    overflow: hidden;
  }

  .meter span { display: block; height: 100%; }
  .meter-cal { background: var(--accent); }
  .meter-cal.is-over { background: var(--stamp); }
  .meter-pro { background: var(--indigo); }
  .meter-pro.is-met { background: var(--accent); }

  .no-target {
    grid-column: 1 / -1;
    padding: 1rem;
    border: 1px dashed var(--line);
    border-radius: var(--radius);
    background: var(--paper);
  }

  .no-target p { margin: 0.35rem 0 0; font-size: 0.86rem; color: var(--ink-soft); }
  .guide-links { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; }
  .no-target-sum { margin-top: 0.65rem; font-size: 0.82rem; color: var(--ink-muted); }

  .oneclick {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
    margin-top: 0.9rem;
    padding-top: 0.85rem;
    border-top: 1px solid var(--line);
  }

  .oneclick-note { font-size: 0.82rem; color: var(--ink-soft); }
  .oneclick-note a { color: var(--accent-ink); font-weight: 700; text-decoration: none; }
  .oneclick-note a:hover { text-decoration: underline; }

  .repeat-action { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.7rem; margin-top: 0.7rem; }
  .repeat-action button, .repeat-action select { border: 0; background: transparent; color: var(--ink-muted); font: inherit; font-size: 0.84rem; padding: 0.3rem 0; cursor: pointer; }
  .repeat-action button:hover, .repeat-action select:hover { color: var(--ink); }
  .repeat-action button:focus-visible, .repeat-action select:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
  .feedback {
    margin: 0;
    min-height: 0;
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--accent-ink);
  }

  .feedback.has-msg { margin-top: 0.6rem; }

  .entries-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    margin-top: 1.1rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--line);
  }

  .entries-head h4 { margin: 0; font-size: 0.92rem; font-weight: 700; }
  .entries-sum { font-size: 0.8rem; color: var(--ink-muted); }

  .empty-entries { margin: 0.75rem 0 0; font-size: 0.86rem; color: var(--ink-soft); }
  .empty-entries a { color: var(--accent-ink); font-weight: 700; }

  .entries { list-style: none; padding: 0; margin: 0; }
  .slot-sep {
    margin-top: 0.75rem;
    padding: 0.2rem 0.5rem;
    background: var(--surface-alt);
    font-size: 0.76rem;
    font-weight: 700;
    color: var(--ink-soft);
    border-radius: 2px;
  }

  .entry-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    flex-wrap: wrap;
    padding: 0.6rem 0;
    border-bottom: 1px solid var(--line);
  }

  .entry-row:last-child { border-bottom: 0; }
  .entry-info { min-width: 0; flex: 1 1 10rem; }
  .entry-info strong { display: block; font-size: 0.92rem; }
  .entry-sub { display: block; font-size: 0.78rem; color: var(--ink-muted); }

  .entry-right {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .entry-kcal { font-size: 0.82rem; font-weight: 700; color: var(--ink-soft); }

  .entry-ctrl { display: inline-flex; align-items: center; gap: 0.3rem; }
  .step-btn {
    width: 1.85rem;
    height: 1.85rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .step-btn:hover { border-color: var(--ink); }
  .servings { min-width: 2rem; text-align: center; font-size: 0.82rem; font-weight: 700; }

  .add-tabs { margin-bottom: 0.85rem; }

  .food-list {
    list-style: none;
    padding: 0;
    margin: 0;
    max-height: 24rem;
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
  .food-meta { min-width: 0; }
  .food-meta strong { display: block; font-size: 0.9rem; }
  .food-meta span { display: block; font-size: 0.78rem; color: var(--ink-muted); }
  .conflict-txt { color: var(--stamp) !important; font-weight: 700; }

  .lib-bar {
    display: flex;
    justify-content: space-between;
    font-size: 0.82rem;
    color: var(--ink-soft);
    margin-bottom: 0.5rem;
  }
  .lib-bar a { color: var(--accent-ink); font-weight: 700; text-decoration: none; }

  .manual-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
    margin-bottom: 0.85rem;
  }
  .field { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.8rem; font-weight: 700; color: var(--ink-soft); min-width: 0; }
  .span2 { grid-column: span 2; }

  /* 7-Day Trend Panel */
  .trend-panel { margin-top: 1.25rem; }
  .trend-summary { margin: 0.2rem 0 0; font-size: 0.84rem; color: var(--ink-soft); }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    font-size: 0.78rem;
    color: var(--ink-muted);
  }
  .legend span { display: inline-flex; align-items: center; gap: 0.3rem; }
  .sw { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 2px; }
  .bar-met { background: var(--accent); }
  .bar-miss { background: var(--stamp); }
  .bar-empty { background: var(--ink-muted); opacity: 0.4; }
  .sw.line { height: 0; border-top: 2px dashed var(--ink); border-radius: 0; }

  .calendar {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.4rem;
    list-style: none;
    padding: 0;
    margin: 0 0 1.15rem;
  }

  .cal-day button {
    width: 100%;
    padding: 0.5rem 0.2rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.12rem;
    cursor: pointer;
    min-width: 0;
  }

  .cal-day button.is-selected {
    border-color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--ink);
    background: var(--surface);
  }

  .cal-day .wd { font-size: 0.72rem; color: var(--ink-muted); }
  .cal-day .dt { font-size: 0.8rem; font-weight: 700; }
  .cal-day .mark { font-size: 0.92rem; font-weight: 700; line-height: 1.1; }
  .cal-day .st { font-size: 0.68rem; color: var(--ink-muted); }
  .cal-day.status-met .mark, .cal-day.status-met .st { color: var(--accent-ink); }
  .cal-day.status-miss .mark, .cal-day.status-miss .st { color: var(--stamp); }

  .charts-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1rem;
  }

  @media (min-width: 820px) {
    .charts-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .chart-card {
    padding: 0.85rem 0.95rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
  }

  .chart-card h4 { margin: 0 0 0.45rem; font-size: 0.88rem; font-weight: 700; color: var(--ink-soft); }
  .chart-wrap { width: 100%; }
  svg { display: block; width: 100%; height: auto; }
  .axis { stroke: var(--line); stroke-width: 1; }
  .bar { fill: var(--ink-muted); opacity: 0.35; }
  .bar.status-met { fill: var(--accent); opacity: 0.9; }
  .bar.status-miss { fill: var(--stamp); opacity: 0.85; }
  .target-line { stroke: var(--ink); stroke-width: 1.75; stroke-dasharray: 5 4; }
  text { fill: var(--ink-muted); font-size: 12px; text-anchor: middle; font-family: inherit; }
  .val { fill: var(--ink); font-size: 11px; font-weight: 700; }

  .table-wrap { overflow-x: auto; margin-top: 1rem; }
  .ledger-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
  .ledger-table th, .ledger-table td { text-align: left; padding: 0.48rem 0.5rem; border-bottom: 1px solid var(--line); white-space: nowrap; }
  .ledger-table th { font-size: 0.78rem; color: var(--ink-muted); background: var(--surface-alt); }
  .ledger-table tr.is-row-selected td { background: var(--accent-tint); font-weight: 700; }
  .st-met { color: var(--accent-ink); font-weight: 700; }
  .st-miss { color: var(--stamp); font-weight: 700; }

  .rule-foot {
    margin: 0.85rem 0 0;
    font-size: 0.78rem;
    color: var(--ink-muted);
    line-height: 1.55;
  }

  .quiet-details summary { display: inline-flex; align-items: center; min-height: 2.25rem; cursor: pointer; color: var(--ink-soft); font-size: 0.84rem; list-style: none; }
  .quiet-details summary::-webkit-details-marker { display: none; }
  .quiet-details summary:hover { color: var(--ink); }
  .io-panel { margin-top: 1.1rem; }
  .io-row { margin-top: 0.6rem; }
  .io-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem;
    flex-wrap: wrap;
  }
  .io-title { margin: 0; font-size: 0.95rem; font-weight: 700; }
  .io-sub { margin: 0.15rem 0 0; font-size: 0.8rem; color: var(--ink-muted); }
  .io-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
  .file-btn { position: relative; overflow: hidden; }

  @media (max-width: 520px) {
    svg .st { display: none; }
    .calendar { gap: 0.2rem; }
    .cal-day button { padding: 0.35rem 0.1rem; }
    .cal-day .st { font-size: 0.6rem; }
    text { font-size: 14px; }
  }


  .delete-confirm { color: var(--stamp); }
  .table-more { margin-top: 1rem; }
  .table-more > summary { display: inline-flex; align-items: center; min-height: 2.25rem; color: var(--ink-soft); font-size: 0.86rem; cursor: pointer; list-style: none; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 5px; }
  .table-more > summary::-webkit-details-marker { display: none; }
  .table-more > summary:hover { color: var(--ink); }
  .table-more .table-wrap { margin-top: 0.4rem; }
  .fold > summary { list-style: none; cursor: pointer; display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.5rem; color: var(--ink-muted); font-size: 0.9rem; }
  .fold > summary::-webkit-details-marker { display: none; }
  .fold > summary::after { content: "＋"; font-size: 0.78rem; }
  .fold[open] > summary::after { content: "－"; }
  .fold > summary:hover { color: var(--ink); }
  .fold[open] > :not(summary) { animation: fold-in 180ms var(--ease); }
  @keyframes fold-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .fold[open] > :not(summary) { animation: none; } }
  .add-fold { margin-top: 1.6rem; }
  .add-fold[open] > summary { margin-bottom: 0.6rem; }
  .trend-fold { display: block; margin-top: 2.2rem; }
  .no-target-hint { margin: 0.3rem 0 0; font-size: 0.86rem; color: var(--ink-muted); }
  .no-target-hint a { color: var(--ink-soft); margin-left: 0.4rem; }
  .no-target .no-target-sum { margin-top: 0; font-size: 1.05rem; color: var(--ink); }
  .entry-trigger { display: flex; align-items: baseline; gap: 0.5rem; width: 100%; padding: 0.35rem 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .entry-trigger .entry-kcal { margin-left: auto; color: var(--ink-muted); font-size: 0.86rem; white-space: nowrap; }
  .entry-trigger .servings { color: var(--ink-muted); font-size: 0.82rem; }
  .entry-row.is-open .entry-ctrl { display: flex; align-items: center; flex-wrap: wrap; gap: 0.3rem 0.5rem; padding: 0 0 0.5rem; animation: fold-in 180ms var(--ease); }
  .entry-row.is-open .entry-sub { margin-right: auto; font-size: 0.8rem; color: var(--ink-muted); }
  .food-pick { display: flex; align-items: baseline; gap: 0.6rem; width: 100%; min-height: 2.6rem; padding: 0.45rem 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .food-pick .food-kcal { margin-left: auto; color: var(--ink-muted); font-size: 0.86rem; white-space: nowrap; }
  .food-pick :global(.ico) { color: var(--ink-muted); align-self: center; }
  .food-pick:hover strong { text-decoration: underline; text-underline-offset: 4px; }
  .food-pick:disabled { opacity: 0.5; cursor: not-allowed; }

  /* r6 */
  .gaps { display: block; }
  .gap-box { padding: 0; border: 0 !important; background: transparent; }
  .protein-line { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.2rem 0.6rem; margin: 0.9rem 0 0; font-size: 0.9rem; color: var(--ink-soft); }
  .protein-line.short span[data-testid="pro-gap"] { color: var(--indigo); font-weight: 700; }
  .protein-ratio { color: var(--ink-muted); font-size: 0.82rem; }
  .entries-title { margin: 1.8rem 0 0.3rem; font-size: 1rem; }
  .log-grid { grid-template-columns: 1fr !important; }
  .day-back { margin-left: 0.6rem; border: 0; background: transparent; padding: 0; color: var(--ink-muted); font: inherit; font-size: 0.82rem; font-weight: 400; cursor: pointer; }
</style>
