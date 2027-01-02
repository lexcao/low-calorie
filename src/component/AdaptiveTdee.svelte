<script>
  import { onMount } from 'svelte';
  import { loadLog } from '../helper/log.mjs';
  import { calculateTargets, syncTargets } from '../helper/targets.mjs';
  import {
    WINDOW_OPTIONS, DISCLAIMER, estimateMaintenance, loadExcludedDates, saveExcludedDates, toggleExcludedDate,
    applyCalibration, undoCalibration, loadUndo, currentTarget,
  } from '../helper/adaptiveTdee.mjs';

  export let profile = {};

  let log = { version: 1, days: {}, weights: {} };
  let excluded = [], windowDays = 21, undo = null, current = null;
  let pendingApply = false, message = '', error = '';

  onMount(() => {
    log = loadLog(localStorage);
    excluded = loadExcludedDates(localStorage);
    undo = loadUndo(localStorage);
    current = currentTarget(localStorage);
  });

  $: est = estimateMaintenance(log, { windowDays, excluded, profile });
  $: formula = calculateTargets(profile);
  $: formulaTdee = formula.ok ? Math.round(formula.tdee) : null;
  $: sug = est.suggestion;

  const fmtSlope = (s) => (s > 0 ? '+' : s < 0 ? '−' : '') + Math.abs(s * 7).toFixed(2) + ' kg/周';
  const md = (k) => Number(k.slice(5, 7)) + '/' + Number(k.slice(8));

  function toggle(dateKey) {
    excluded = toggleExcludedDate(excluded, dateKey);
    saveExcludedDates(localStorage, excluded);
    pendingApply = false; message = ''; error = '';
  }
  function apply(confirm = false) {
    if (!sug?.canApply) return;
    const r = syncTargets(localStorage, sug.target, confirm);
    if (r.needsConfirm) { pendingApply = true; return; }
    doApply();
  }
  function doApply() {
    const r = applyCalibration(localStorage, sug.target);
    pendingApply = false;
    if (!r.ok) { error = r.error; return; }
    undo = loadUndo(localStorage);
    current = currentTarget(localStorage);
    error = '';
    message = '已套用新目标 ' + r.target + ' kcal，今日搭配与一周餐单已同步。';
  }
  function undoApply() {
    const r = undoCalibration(localStorage);
    if (!r.ok) { error = r.error; return; }
    undo = null;
    current = currentTarget(localStorage);
    error = '';
    message = '已撤销，今日搭配恢复为 ' + r.plan + ' kcal，一周餐单恢复为 ' + r.weekly + ' kcal。';
  }
</script>

<details class="calib" id="calibrate">
  <summary>用最近记录校准{#if est.sufficient && est.maintenanceKcal !== null}<span class="calib-sum nums"> · 估算维持 {est.maintenanceKcal} kcal</span>{/if}</summary>
  <div class="calib-body">
    <p class="calib-lead">用截至昨天的饮食与体重记录，反推你实际的每日维持热量。{DISCLAIMER}</p>
    <p class="calib-window nums">
      统计范围 {est.rangeText}（{windowDays} 天）
      {#each WINDOW_OPTIONS.filter(n => n !== windowDays) as n}<button type="button" class="text-btn" on:click={() => { windowDays = n; pendingApply = false; }}>改看最近 {n} 天</button>{/each}
    </p>

    {#if !est.sufficient}
      <div class="calib-missing" data-testid="calib-missing">
        <p>记录还不够，暂时无法估算：</p>
        <ul>{#each est.missing as m}<li>{m.text}</li>{/each}</ul>
        <p class="calib-note nums">目前：饮食记录 {est.counts.foodDays} 天 · 体重记录 {est.counts.weights} 次{#if est.counts.excludedDays} · 已排除 {est.counts.excludedDays} 天{/if}</p>
      </div>
    {:else}
      <dl class="calib-compare nums" data-testid="calib-compare">
        <div class="is-main"><dt>按记录估算维持热量</dt><dd>{est.maintenanceKcal} <small>kcal</small></dd></div>
        <div><dt>公式估算 TDEE</dt><dd>{formulaTdee === null ? '未填写资料' : formulaTdee + ' kcal'}</dd></div>
        <div><dt>当前热量目标</dt><dd>{current === null ? '未设置' : current + ' kcal'}</dd></div>
      </dl>
      <p class="calib-note nums">纳入 {est.counts.foodDays} 个饮食记录日，日均摄入 {est.avgLoggedKcal} kcal；{est.counts.weights} 次体重记录，趋势 {fmtSlope(est.slopeKgPerDay)}。空白日不计入平均，今天的记录不计入。</p>

      {#if est.abnormal || !sug.canApply}
        <p class="banner banner-warn" data-testid="calib-blocked">{sug.blockedReason}</p>
      {:else}
        <div class="calib-suggest nums" data-testid="calib-suggest">
          <p>沿用当前减脂档位（每日缺口 {sug.deficit} kcal），建议新目标 <strong>{sug.target} kcal</strong>{#if current !== null}，当前 {current} kcal{/if}。</p>
          {#each sug.notes as n}<p class="calib-note">{n}</p>{/each}
          {#if !pendingApply}
            <button type="button" class="btn btn-ink btn-sm" on:click={() => apply()}>套用新目标</button>
          {:else}
            <div class="banner banner-ok">
              <p>今日搭配与一周餐单的热量目标将改为 {sug.target} kcal。</p>
              <button type="button" class="btn btn-accent btn-sm" on:click={doApply}>确认套用</button>
              <button type="button" class="btn btn-ghost btn-sm" on:click={() => pendingApply = false}>取消</button>
            </div>
          {/if}
        </div>
      {/if}
    {/if}

    {#if undo}
      <p class="calib-undo nums"><button type="button" class="text-btn" on:click={undoApply}>撤销这次调整</button><span>套用前：今日搭配 {undo.before.plan} kcal · 一周餐单 {undo.before.weekly} kcal</span></p>
    {/if}
    <div aria-live="polite">
      {#if message}<p class="calib-msg nums">{message}</p>{/if}
      {#if error}<p class="banner banner-warn">{error}</p>{/if}
    </div>

    {#if est.foodDays.length || est.excludedDays.length}
      <div class="calib-days">
        <p class="calib-days-title">饮食记录日 <span>只记了一部分的那天可以勾选排除，排除后立即重算</span></p>
        <ul class="calib-day-list nums">
          {#each [...est.foodDays, ...est.excludedDays].sort((a, b) => a.dateKey < b.dateKey ? -1 : 1) as d}
            <li class:is-excluded={d.excluded}>
              <label>
                <input type="checkbox" checked={d.excluded} on:change={() => toggle(d.dateKey)} aria-label={'排除 ' + md(d.dateKey) + ' 的饮食记录'} />
                <span class="d">{md(d.dateKey)}</span>
                <span class="k">{d.kcal}</span>
              </label>
            </li>
          {/each}
        </ul>
        {#if est.excludedDays.length}<p class="calib-note nums">已排除 {est.excludedDays.length} 天：{est.excludedDays.map(d => md(d.dateKey)).join('、')}</p>{/if}
      </div>
    {/if}
  </div>
</details>

<style>
  .calib { margin-top: 1.25rem; border-top: 1px solid var(--line); padding-top: 0.4rem; }
  .calib > summary { list-style: none; cursor: pointer; display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.5rem; color: var(--ink-muted); font-size: 0.92rem; }
  .calib > summary::-webkit-details-marker { display: none; }
  .calib > summary::after { content: "＋"; font-size: 0.78rem; }
  .calib[open] > summary::after { content: "－"; }
  .calib > summary:hover { color: var(--ink); }
  .calib-sum { color: var(--ink-soft); }
  .calib-body { padding: 0.25rem 0 0.5rem; max-width: 46rem; }
  .calib-lead, .calib-window, .calib-note, .calib-msg { margin: 0.3rem 0; font-size: 0.84rem; color: var(--ink-muted); line-height: 1.6; }
  .calib-window { display: flex; flex-wrap: wrap; gap: 0.2rem 0.9rem; }
  .text-btn { padding: 0; border: 0; background: transparent; color: var(--accent-ink); font: inherit; font-size: 0.84rem; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .calib-missing p { margin: 0.3rem 0; }
  .calib-missing ul { margin: 0.2rem 0 0.4rem; padding-left: 1.2rem; color: var(--ink-soft); font-size: 0.88rem; line-height: 1.7; }
  .calib-compare { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.55rem; margin: 0.75rem 0 0.4rem; }
  .calib-compare div { padding: 0.65rem 0.75rem; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); min-width: 0; }
  .calib-compare .is-main { border-left: 3px solid var(--accent); background: var(--paper); }
  .calib-compare dt { font-size: 0.76rem; color: var(--ink-muted); }
  .calib-compare dd { margin: 0.15rem 0 0; font-size: 1.05rem; font-weight: 700; }
  .calib-compare .is-main dd { font-size: 1.35rem; }
  .calib-compare small { font-size: 0.8rem; font-weight: 400; color: var(--ink-soft); }
  .calib-suggest { margin-top: 0.7rem; }
  .calib-suggest p { margin: 0 0 0.5rem; font-size: 0.9rem; }
  .calib-suggest .banner p { margin: 0 0 0.5rem; }
  .calib-undo { display: flex; flex-wrap: wrap; gap: 0.2rem 0.8rem; margin: 0.6rem 0 0; font-size: 0.82rem; color: var(--ink-muted); }
  .calib-msg { color: var(--accent-ink); }
  .calib-days { margin-top: 0.9rem; }
  .calib-days-title { margin: 0 0 0.4rem; font-size: 0.84rem; font-weight: 700; color: var(--ink-soft); }
  .calib-days-title span { margin-left: 0.4rem; font-weight: 400; color: var(--ink-muted); font-size: 0.78rem; }
  .calib-day-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(6.2rem, 1fr)); gap: 0.25rem 0.5rem; }
  .calib-day-list label { display: flex; align-items: center; gap: 0.35rem; font-size: 0.82rem; color: var(--ink-soft); cursor: pointer; min-height: 1.8rem; }
  .calib-day-list .k { color: var(--ink-muted); }
  .calib-day-list .k::after { content: " kcal"; font-size: 0.72rem; }
  .calib-day-list .is-excluded .d, .calib-day-list .is-excluded .k { text-decoration: line-through; color: var(--ink-muted); }
  @media (max-width: 520px) {
    .calib-compare { grid-template-columns: 1fr 1fr; }
    .calib-compare .is-main { grid-column: 1 / -1; }
  }
</style>
