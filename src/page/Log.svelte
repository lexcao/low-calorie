<script>
  import { onMount } from 'svelte';
  import TopBar from '../component/TopBar.svelte';
  import { MEAL_SLOTS, FOOD_LIBRARY, formatDateKey, loadPlanFromStorage } from '../helper/planner.mjs';
  import { loadDishes, dishConflicts, drawDish } from '../helper/dishes.mjs';
  import { loadAvoid } from '../helper/avoid.mjs';
  import {
    RULE_TEXT, TAKEOUT_HOME_FOODS, loadLog, saveLog, dayEntries, summarizeEntries, resolveTarget, computeGap,
    buildTrend, addLogEntry, addCustomToLog, addDishToLog, removeLogEntry, changeServings, checkInFromPlan,
    exportLog, exportFileName, validateImport, mergeLogs, countLog, lastNDays, weekdayLabel, slotLabel, shiftDateKey,
  } from '../helper/log.mjs';

  const todayKey = formatDateKey();
  const earliest = shiftDateKey(todayKey, -6);
  let log = { version: 1, days: {} };
  let dishes = [], avoid = [], plan = { entries: [] };
  let selected = todayKey;
  let tick = 0;
  let message = '', error = '';
  let deleting = '';
  let tab = 'takeout';
  let manual = { name: '', slot: 'lunch', calories: '', protein: '', carbs: '', fat: '', servings: 1 };
  let pending = null; // { log, counts, name }
  let fileInput;

  const reloadContext = () => {
    dishes = loadDishes(localStorage);
    avoid = loadAvoid(localStorage);
    plan = loadPlanFromStorage(localStorage, todayKey);
    tick++;
  };
  onMount(() => { log = loadLog(localStorage); reloadContext(); });

  function persist(next, okMessage) {
    if (!saveLog(localStorage, next)) { error = '保存失败，请检查浏览器存储设置。'; return false; }
    log = next; error = ''; if (okMessage) message = okMessage; tick++; return true;
  }

  $: entries = dayEntries(log, selected);
  $: totals = summarizeEntries(entries);
  $: target = (tick, typeof localStorage !== 'undefined' ? resolveTarget(localStorage, selected, todayKey) : { hasTarget: false });
  $: gap = computeGap(totals, target);
  $: trend = (tick, log, typeof localStorage !== 'undefined' ? buildTrend(localStorage, log, todayKey) : { days: [], metDays: 0, loggedDays: 0 });
  $: days7 = lastNDays(todayKey);
  $: planLogged = new Set(entries.map(e => e.planEntryId).filter(Boolean));
  $: planPending = selected === todayKey ? (plan.entries || []).filter(e => !planLogged.has(e.id)).length : 0;
  $: libraryBlocked = dishes.filter(d => dishConflicts(d, avoid).length).length;
  $: groups = MEAL_SLOTS.map(s => ({ ...s, items: entries.filter(e => e.slot === s.id) })).filter(g => g.items.length);
  $: savedCount = countLog(log);

  function oneClick() {
    if (selected !== todayKey) { error = '一键打卡只用于今天的今日搭配。'; return; }
    const fresh = loadPlanFromStorage(localStorage, todayKey); plan = fresh;
    if (!fresh.entries.length) { message = ''; error = '今日搭配还是空的，先去今日搭配安排，或在下面手动添加。'; return; }
    const r = checkInFromPlan(log, fresh, todayKey);
    if (!r.added && r.skipped) { persist(log, '今日搭配的 ' + r.skipped + ' 项都已打卡，没有重复计入。'); return; }
    persist(r.log, '已打卡 ' + r.added + ' 项' + (r.skipped ? '，跳过 ' + r.skipped + ' 项已记录的' : '') + '。');
  }
  function addFood(food) { const r = addLogEntry(log, selected, food, food.defaultSlot, 1); if (r.ok) persist(r.log, '已记录 ' + food.name + '。'); else error = r.error; }
  function addDish(d) { const r = addDishToLog(log, selected, d, d.category === '早餐' ? 'breakfast' : d.category === '加餐' ? 'snack' : 'lunch', loadAvoid(localStorage)); if (r.ok) persist(r.log, '已记录 ' + d.name + '。'); else error = r.error; }
  function addManual() { const r = addCustomToLog(log, selected, manual); if (!r.ok) { error = r.error; return; } if (persist(r.log, '已记录 ' + r.entry.name + '。')) manual = { name: '', slot: manual.slot, calories: '', protein: '', carbs: '', fat: '', servings: 1 }; }
  function remove(id) { if (deleting !== id) { deleting = id; return; } if (persist(removeLogEntry(log, selected, id), '已删除这条记录。')) deleting = ''; }
  function portion(id, delta) { persist(changeServings(log, selected, id, delta)); }
  function pick(dateKey) { selected = dateKey; message = ''; error = ''; deleting = ''; }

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
    if (savedCount.entries > 0) { pending = { log: r.log, counts: r.counts, name: file.name }; message = ''; return; }
    persist(r.log, '已恢复 ' + r.counts.days + ' 天、' + r.counts.entries + ' 条打卡记录。');
  }
  function applyPending(mode) {
    if (!pending) return;
    if (mode === 'merge') { const m = mergeLogs(log, pending.log); persist(m.log, '已合并 ' + m.added + ' 条记录' + (m.skipped ? '，跳过 ' + m.skipped + ' 条已有的' : '') + '。'); }
    else persist(pending.log, '已用文件替换，现有 ' + pending.counts.days + ' 天、' + pending.counts.entries + ' 条打卡记录。');
    pending = null;
  }

  // 趋势图坐标
  const W = 640, H = 210, L = 44, R = 12, T = 16, B = 40;
  function chart(days, key, targetKey) {
    const values = days.flatMap(d => [d.totals[key], d.target.hasTarget ? d.target[targetKey] : 0]);
    const max = Math.max(1, ...values) * 1.15;
    const iw = (W - L - R) / Math.max(1, days.length);
    const y = v => T + (H - T - B) * (1 - v / max);
    return { max, iw, y, bars: days.map((d, i) => ({ d, x: L + iw * i + iw * 0.22, w: iw * 0.56, y: y(d.totals[key]), h: y(0) - y(d.totals[key]), cx: L + iw * i + iw / 2 })) };
  }
  $: calChart = chart(trend.days, 'calories', 'calories');
  $: proChart = chart(trend.days, 'protein', 'protein');
  function targetSegments(c, key) {
    const segs = [];
    c.bars.forEach((b, i) => { if (b.d.target.hasTarget) segs.push({ x1: L + c.iw * i + 2, x2: L + c.iw * (i + 1) - 2, y: c.y(b.d.target[key]), v: b.d.target[key] }); });
    return segs;
  }
  const fmtDay = k => k.slice(5).replace('-', '/');
  const statusMark = { met: '✓', miss: '✕', empty: '·', 'no-target': '?' };
</script>

<main class="page">
  <TopBar title="饮食打卡" sideHref="/#/plan" sideLabel="今日搭配"/>
  <header>
    <p class="eyebrow">记下真正吃了什么</p>
    <h1>饮食打卡与趋势复盘</h1>
    <p class="hint">从今日搭配一键打卡，或手动记录外食和自定义菜品。记录只保存在本机浏览器。</p>
  </header>

  <section class="card" aria-labelledby="day-title">
    <div class="day-head">
      <h2 id="day-title">{selected === todayKey ? '今天' : selected} · {weekdayLabel(selected)}</h2>
      <div class="chips" role="group" aria-label="选择日期">
        {#each days7 as d}<button type="button" class="chip" class:active={selected === d} aria-pressed={selected === d} on:click={() => pick(d)}>{d === todayKey ? '今天' : fmtDay(d)}</button>{/each}
      </div>
    </div>

    <div class="gaps" data-testid="gaps">
      {#if gap}
        <div class="gap">
          <span class="gap-label">热量</span>
          <strong class:over={gap.calories.over} data-testid="cal-gap">{gap.calories.text}</strong>
          <span class="gap-sub">实际 {totals.calories} / 目标 {gap.calories.target} kcal</span>
        </div>
        <div class="gap">
          <span class="gap-label">蛋白质</span>
          <strong class:short={!gap.protein.met} data-testid="pro-gap">{gap.protein.text}</strong>
          <span class="gap-sub">实际 {totals.protein} / 目标 {gap.protein.target} g</span>
        </div>
        <p class="hint source">目标 {target.calories} kcal · 蛋白质目标 {target.protein} g · <span class="nowrap">来自{target.source}</span></p>
      {:else}
        <div class="guide" data-testid="no-target">
          <strong>还没有设定热量目标</strong>
          <p>设定后这里会显示当日热量和蛋白质相对目标的缺口。</p><p class="guide-links"><a href="/#/targets">去热量目标计算器 →</a><a href="/#/plan">去今日搭配设置预算 →</a></p>
          <p class="hint">当天已记录 {totals.calories} kcal · 蛋白质 {totals.protein} g</p>
        </div>
      {/if}
    </div>

    {#if selected === todayKey}
      <div class="oneclick">
        <button type="button" class="primary" on:click={oneClick}>从今日搭配一键打卡</button>
        <span class="hint">{plan.entries.length ? '今日搭配有 ' + plan.entries.length + ' 项，其中 ' + planPending + ' 项未打卡' : '今日搭配还是空的'} · <a href="/#/plan">查看今日搭配 →</a></span>
      </div>
    {/if}
    <p class="feedback" aria-live="polite">{message}</p>
    {#if error}<p class="alert" role="alert">{error}</p>{/if}

    <h3>已记录</h3>
    {#if !entries.length}<p class="hint">这一天还没有打卡记录。</p>{/if}
    <ul class="entries" data-testid="entries">
      {#each groups as g}
        <li class="slot-label">{g.label}</li>
        {#each g.items as e (e.id)}
          <li class="entry">
            <div class="entry-main">
              <strong>{e.name}</strong>
              <span class="hint">{e.portion}{e.source === 'plan' ? ' · 来自今日搭配' : e.source === 'dish' ? ' · 来自菜品库' : ''}</span>
            </div>
            <div class="entry-nums">{Math.round(e.calories * e.servings)} kcal · 蛋白 {Math.round(e.protein * e.servings * 10) / 10} g</div>
            <div class="entry-actions">
              <button type="button" aria-label={'减少 ' + e.name + ' 份数'} on:click={() => portion(e.id, -0.5)}>−</button>
              <span class="servings">×{e.servings}</span>
              <button type="button" aria-label={'增加 ' + e.name + ' 份数'} on:click={() => portion(e.id, 0.5)}>＋</button>
              <button type="button" class:danger={deleting === e.id} on:click={() => remove(e.id)}>{deleting === e.id ? '确认删除' : '删除'}</button>
              {#if deleting === e.id}<button type="button" on:click={() => deleting = ''}>取消</button>{/if}
            </div>
          </li>
        {/each}
      {/each}
    </ul>
  </section>

  <section class="card" aria-labelledby="add-title">
    <h2 id="add-title">手动添加{selected === todayKey ? '' : '到 ' + selected}</h2>
    <div class="tabs" role="tablist" aria-label="添加方式">
      <button type="button" role="tab" aria-selected={tab === 'takeout'} class:active={tab === 'takeout'} on:click={() => tab = 'takeout'}>常见外食与家常菜</button>
      <button type="button" role="tab" aria-selected={tab === 'library'} class:active={tab === 'library'} on:click={() => tab = 'library'}>我的菜品库</button>
      <button type="button" role="tab" aria-selected={tab === 'manual'} class:active={tab === 'manual'} on:click={() => tab = 'manual'}>手填</button>
    </div>
    {#if tab === 'takeout'}
      <ul class="foods">
        {#each TAKEOUT_HOME_FOODS as f}
          <li><div><strong>{f.name}</strong><span class="hint">{f.portion} · {f.calories} kcal · 蛋白 {f.protein} g</span></div><button type="button" on:click={() => addFood(f)} aria-label={'记录 ' + f.name}>＋ 记录</button></li>
        {/each}
      </ul>
    {:else if tab === 'library'}
      <p class="hint">我的菜品库 · <a href="/#/library">管理菜品库 →</a></p>
      {#if !dishes.length || libraryBlocked === dishes.length}<p>{drawDish(dishes, avoid).error} <a href="/#/library">我的菜品库</a></p>{/if}
      <ul class="foods">
        {#each dishes as d}
          <li>
            <div><strong>{d.name}</strong><span class="hint">{d.category} · {d.calories} kcal · 蛋白 {d.protein} g</span>{#if dishConflicts(d, avoid).length}<span class="warn">含忌口：{dishConflicts(d, avoid).join('、')}</span>{/if}</div>
            <button type="button" disabled={dishConflicts(d, avoid).length > 0} on:click={() => addDish(d)} aria-label={'记录 ' + d.name}>＋ 记录</button>
          </li>
        {/each}
      </ul>
    {:else}
      <form on:submit|preventDefault={addManual}>
        <div class="grid">
          <label>名称<input bind:value={manual.name} maxlength="32" placeholder="例如 楼下牛肉粉"/></label>
          <label>餐次<select bind:value={manual.slot}>{#each MEAL_SLOTS as s}<option value={s.id}>{s.label}</option>{/each}</select></label>
          <label>份数<input type="number" bind:value={manual.servings} min="0.5" max="20" step="0.5"/></label>
          <label>热量 kcal<input type="number" bind:value={manual.calories} min="1" max="5000"/></label>
          <label>蛋白质 g<input type="number" bind:value={manual.protein} min="0" max="500" step="any"/></label>
          <label>碳水 g<input type="number" bind:value={manual.carbs} min="0" max="500" step="any"/></label>
          <label>脂肪 g<input type="number" bind:value={manual.fat} min="0" max="500" step="any"/></label>
        </div>
        <button type="submit" class="primary">添加记录</button>
      </form>
    {/if}
  </section>

  <section class="card" aria-labelledby="trend-title">
    <h2 id="trend-title">近 7 天达标复盘</h2>
    <p class="hint rule" data-testid="rule">{RULE_TEXT} 过去某天如果当天的今日搭配存过预算，就用那天的预算作为目标，否则用当前目标。</p>
    <p class="summary" data-testid="trend-summary">近 7 天记录了 <strong>{trend.loggedDays}</strong> 天，达标 <strong>{trend.metDays}</strong> 天。</p>
    <ol class="calendar" data-testid="calendar">
      {#each trend.days as d}
        <li class={'day status-' + d.status}>
          <button type="button" class:active={selected === d.dateKey} on:click={() => pick(d.dateKey)} aria-label={d.dateKey + ' ' + d.weekday + ' ' + d.label}>
            <span class="wd">{d.weekday}</span>
            <span class="dt">{fmtDay(d.dateKey)}</span>
            <span class="mark" aria-hidden="true">{statusMark[d.status]}</span>
            <span class="st">{d.label}</span>
          </button>
        </li>
      {/each}
    </ol>

    <h3>热量趋势（kcal）</h3>
    <div class="chart-wrap">
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label="近 7 天实际热量与热量目标" data-testid="chart-cal">
        <line x1={L} x2={W - R} y1={calChart.y(0)} y2={calChart.y(0)} class="axis"/>
        {#each calChart.bars as b}
          <rect x={b.x} y={b.y} width={b.w} height={Math.max(0, b.h)} rx="3" class={'bar status-' + b.d.status}/>
          {#if b.d.entries.length}<text x={b.cx} y={b.y - 5} class="val">{b.d.totals.calories}</text>{/if}
          <text x={b.cx} y={H - 22} class="lbl">{fmtDay(b.d.dateKey)}</text>
          <text x={b.cx} y={H - 7} class="lbl st">{statusMark[b.d.status]} {b.d.label}</text>
        {/each}
        {#each targetSegments(calChart, 'calories') as s}<line x1={s.x1} x2={s.x2} y1={s.y} y2={s.y} class="target-line"/>{/each}
      </svg>
    </div>
    <h3>蛋白质趋势（g）</h3>
    <div class="chart-wrap">
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label="近 7 天实际蛋白质与蛋白质目标" data-testid="chart-pro">
        <line x1={L} x2={W - R} y1={proChart.y(0)} y2={proChart.y(0)} class="axis"/>
        {#each proChart.bars as b}
          <rect x={b.x} y={b.y} width={b.w} height={Math.max(0, b.h)} rx="3" class={'bar protein status-' + b.d.status}/>
          {#if b.d.entries.length}<text x={b.cx} y={b.y - 5} class="val">{b.d.totals.protein}</text>{/if}
          <text x={b.cx} y={H - 22} class="lbl">{fmtDay(b.d.dateKey)}</text>
          <text x={b.cx} y={H - 7} class="lbl st">{statusMark[b.d.status]} {b.d.label}</text>
        {/each}
        {#each targetSegments(proChart, 'protein') as s}<line x1={s.x1} x2={s.x2} y1={s.y} y2={s.y} class="target-line"/>{/each}
      </svg>
    </div>
    <p class="legend"><span><i class="sw bar-met"></i>达标</span><span><i class="sw bar-miss"></i>未达标</span><span><i class="sw bar-empty"></i>未记录 / 无目标</span><span><i class="sw line"></i>目标线</span></p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>日期</th><th>热量</th><th>蛋白质</th><th>状态</th></tr></thead>
        <tbody>
          {#each trend.days as d}
            <tr><td>{fmtDay(d.dateKey)} {d.weekday}</td><td>{d.entries.length ? d.totals.calories : '—'}{d.target.hasTarget ? ' / ' + d.target.calories : ''}</td><td>{d.entries.length ? d.totals.protein : '—'}{d.target.hasTarget ? ' / ' + d.target.protein : ''}</td><td>{statusMark[d.status]} {d.label}</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>

  <section class="card" aria-labelledby="io-title">
    <h2 id="io-title">导出与恢复</h2>
    <p class="hint">导出文件只包含饮食打卡记录，不含热量目标和菜品库。当前共 {savedCount.days} 天、{savedCount.entries} 条。</p>
    <div class="io">
      <button type="button" on:click={download}>导出 JSON</button>
      <label class="file"><span>从 JSON 恢复</span><input bind:this={fileInput} type="file" accept="application/json,.json" on:change={onFile}/></label>
    </div>
    {#if pending}
      <div class="notice" role="alertdialog" aria-label="选择恢复方式">
        <p>文件「{pending.name}」校验通过，包含 {pending.counts.days} 天、{pending.counts.entries} 条记录。当前已有 {savedCount.days} 天、{savedCount.entries} 条记录，请选择恢复方式。</p>
        <div class="io"><button type="button" class="primary" on:click={() => applyPending('merge')}>合并到现有记录</button><button type="button" on:click={() => applyPending('replace')}>替换现有记录</button><button type="button" on:click={() => pending = null}>取消</button></div>
      </div>
    {/if}
  </section>
</main>

<style>
.page{width:min(100% - 2.5rem,46rem);margin:auto;padding:1.25rem 0 4rem;text-align:left;--warn:#c2552d}
@media(prefers-color-scheme:dark){.page{--warn:#e88460}}
.card{background:var(--slip);border:1px solid var(--line);border-radius:1.15rem;box-shadow:var(--shadow);padding:1.2rem;margin:1rem 0}
header{padding:1.5rem 0 1.1rem}header p,h1{margin:0}h1{font-size:clamp(1.5rem,4vw,2rem);line-height:1.3}
.eyebrow{color:var(--green-ink);font-size:.75rem;font-weight:700;letter-spacing:.08em;margin-bottom:.35rem}
.hint{color:var(--ink-soft);font-size:.82rem;line-height:1.6}
h2{margin:0 0 .8rem;font-size:1.15rem}h3{margin:1.2rem 0 .5rem;font-size:.98rem}
a{color:var(--green-ink)}
button{padding:.45rem .8rem;border:1px solid var(--line);border-radius:999px;background:var(--paper);color:var(--ink);font:inherit;cursor:pointer}
button:disabled{opacity:.5;cursor:not-allowed}
button.primary{background:var(--ink);color:var(--paper);border-color:var(--ink)}
button.danger{border-color:var(--warn);color:var(--warn)}
.day-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.6rem}.day-head h2{margin:0}
.chips{display:flex;flex-wrap:wrap;gap:.35rem}.chip{padding:.3rem .6rem;font-size:.82rem}.chip.active,.tabs button.active{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.gaps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.7rem;margin:1rem 0 .6rem}
.gap{display:grid;gap:.25rem;padding:.9rem;background:var(--paper);border-radius:.8rem;min-width:0}
.gap-label{font-size:.8rem;color:var(--ink-soft)}.gap strong{font-size:clamp(1.15rem,4.5vw,1.6rem);overflow-wrap:anywhere;color:var(--green-ink)}
.gap strong.over,.gap strong.short{color:var(--warn)}.gap-sub{font-size:.8rem;color:var(--ink-soft)}
.source{grid-column:1 / -1;margin:0}.nowrap{white-space:nowrap}
.guide{grid-column:1 / -1;padding:.9rem;border:1px dashed var(--line);border-radius:.8rem}.guide p{margin:.35rem 0}.guide-links{display:flex;flex-wrap:wrap;gap:.3rem 1.2rem}.guide-links a{white-space:nowrap}
.oneclick{display:flex;flex-wrap:wrap;align-items:center;gap:.6rem;margin:.8rem 0}
.feedback{margin:.4rem 0;min-height:1.2em}.alert{color:var(--warn);font-weight:700}
.entries{list-style:none;margin:0;padding:0}.slot-label{font-size:.78rem;color:var(--ink-soft);font-weight:700;margin-top:.6rem}
.entry{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.3rem .8rem;align-items:center;border-top:1px solid var(--line);padding:.6rem 0}
.entry-main{display:grid;min-width:0;overflow-wrap:anywhere}.entry-nums{font-size:.85rem;white-space:nowrap}
.entry-actions{grid-column:1 / -1;display:flex;flex-wrap:wrap;align-items:center;gap:.35rem}.entry-actions button{padding:.25rem .6rem}.servings{min-width:2.4rem;text-align:center;font-size:.85rem}
.tabs{display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:.8rem}.tabs button{font-size:.88rem}
.foods{list-style:none;margin:0;padding:0;max-height:22rem;overflow:auto}
.foods li{display:flex;justify-content:space-between;align-items:center;gap:.6rem;border-top:1px solid var(--line);padding:.55rem 0}
.foods li div{display:grid;min-width:0;overflow-wrap:anywhere}.foods button{flex:none}
.warn{color:var(--warn);font-size:.82rem;font-weight:700}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.8rem;margin-bottom:.9rem}
label{display:grid;gap:.3rem;font-size:.88rem}
input:not([type=file]),select{box-sizing:border-box;width:100%;min-width:0;padding:.5rem;border:1px solid var(--line);border-radius:.5rem;background:var(--paper);color:var(--ink);font:inherit}
.rule{margin-top:0}.summary{margin:.4rem 0 .8rem}
.calendar{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.35rem}
.calendar button{width:100%;display:grid;gap:.1rem;justify-items:center;padding:.5rem .1rem;border-radius:.7rem;font-size:.78rem}
.calendar button.active{outline:2px solid var(--ink);outline-offset:1px}
.calendar .wd{color:var(--ink-soft)}.calendar .dt{font-weight:700}.calendar .mark{font-size:1rem;line-height:1.2}.calendar .st{font-size:.7rem}
.status-met .mark,.status-met .st{color:var(--green-ink)}.status-miss .mark,.status-miss .st{color:var(--warn)}
.chart-wrap{width:100%}svg{display:block;width:100%;height:auto}
.axis{stroke:var(--line);stroke-width:1}.bar{fill:var(--ink-soft);opacity:.45}.bar.status-met{fill:var(--green);opacity:.9}.bar.status-miss{fill:var(--warn);opacity:.85}
.target-line{stroke:var(--ink);stroke-width:2;stroke-dasharray:6 4}
text{fill:var(--ink-soft);font-size:13px;text-anchor:middle;font-family:inherit}.val{fill:var(--ink);font-size:12px}
.legend{display:flex;flex-wrap:wrap;gap:.9rem;font-size:.8rem;color:var(--ink-soft)}.legend span{display:inline-flex;align-items:center;gap:.3rem}
.sw{display:inline-block;width:.8rem;height:.8rem;border-radius:.2rem}.bar-met{background:var(--green)}.bar-miss{background:var(--warn)}.bar-empty{background:var(--ink-soft);opacity:.45}.sw.line{height:0;border-top:2px dashed var(--ink);border-radius:0}
.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:.85rem;margin-top:.6rem}th,td{text-align:left;padding:.4rem .3rem;border-bottom:1px solid var(--line);white-space:nowrap}
.io{display:flex;flex-wrap:wrap;align-items:center;gap:.6rem;margin-top:.6rem}
.file{display:inline-flex;gap:.4rem;align-items:center;font-size:.88rem;flex-wrap:wrap}.file span{white-space:nowrap}.file input{max-width:14rem;font-size:.8rem}
.notice{margin-top:1rem;padding:.8rem;border:1px solid var(--green);border-radius:.7rem;overflow-wrap:anywhere}
@media(max-width:520px){svg .st{display:none}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.gaps{grid-template-columns:1fr}.calendar{gap:.2rem}.calendar button{padding:.4rem 0}.calendar .st{font-size:.62rem}text{font-size:15px}}
</style>
