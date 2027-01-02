<script>
  import { onMount } from 'svelte';
  import { getLatestWeight, loadLog } from '../helper/log.mjs';
  import TopBar from '../component/TopBar.svelte';
  import Icon from '../component/Icon.svelte';
  import { calculateTargets, loadProfile, saveProfile, syncTargets, loadSyncedTarget } from '../helper/targets.mjs';
  import { loadPlanFromStorage, TARGET_STORAGE_KEY } from '../helper/planner.mjs';
  import { WEEKLY_KEY, deserializeWeekly } from '../helper/weekly.mjs';
  import AdaptiveTdee from '../component/AdaptiveTdee.svelte';

  let touched = {}, synced = null, latestWeight = null;
  let profile = { height: '', weight: '', age: '', sex: 'female', activity: 'sedentary', speed: 'standard' };
  let ready = false, pending = null, feedback = null;

  $: result = calculateTargets(profile);
  $: if (ready) { saveProfile(localStorage, profile); pending = null; feedback = null; }

  onMount(() => {
    profile = { ...profile, ...loadProfile(localStorage) };
    latestWeight = getLatestWeight(loadLog(localStorage));
    ready = true;
    const value = loadSyncedTarget(localStorage);
    if (
      value !== null &&
      loadPlanFromStorage(localStorage).calorieTarget === value &&
      deserializeWeekly(localStorage.getItem(WEEKLY_KEY), localStorage.getItem(TARGET_STORAGE_KEY) || 1500).target === value
    ) {
      synced = value;
    }
  });

  function sync(confirm = false) {
    const r = syncTargets(localStorage, result.target, confirm);
    if (r.needsConfirm) pending = r;
    else {
      pending = null;
      feedback = r;
      if (r.ok) synced = r.target;
    }
  }
</script>

<main class="workbench">
  <TopBar title="热量目标计算器" sideHref="/#/library" sideLabel="我的菜品库" />

  <div class="page-head">
    <div>
      <h2 class="page-title">热量目标计算器</h2>
    </div>
    {#if synced !== null}
      <span class="sync-pill nums">已同步预算 {synced} kcal</span>
    {/if}
  </div>

  <div class="targets-grid">
    <section class="panel" aria-label="身体与活动参数">
      <div class="panel-head">
        <h3 class="with-ico"><Icon name="pencil" size={17} />基础参数</h3>
      </div>
      <div class="form-grid">
        <label class="field">
          <span>身高（cm）</span>
          <input
            class="field-input nums"
            type="number"
            min="50"
            max="250"
            placeholder="例如 170"
            bind:value={profile.height}
            on:input={() => touched = { ...touched, height: true }}
            on:blur={() => touched = { ...touched, height: true }}
            aria-invalid={!!(touched.height && result.errors?.height)}
          />
          {#if touched.height && result.errors?.height}<small class="field-err">{result.errors.height}</small>{/if}
        </label>

        <label class="field">
          <span>体重（kg）</span>
          <input
            class="field-input nums"
            type="number"
            min="20"
            max="300"
            placeholder="例如 65"
            bind:value={profile.weight}
            on:input={() => touched = { ...touched, weight: true }}
            on:blur={() => touched = { ...touched, weight: true }}
            aria-invalid={!!(touched.weight && result.errors?.weight)}
          />
          {#if latestWeight}
            <button type="button" class="weight-action" on:click={() => profile = { ...profile, weight: latestWeight.weight }}>带入最新打卡体重（{latestWeight.weight.toFixed(1)} kg，{Number(latestWeight.date.slice(5, 7))}/{Number(latestWeight.date.slice(8))}）</button>
          {/if}
          {#if touched.weight && result.errors?.weight}<small class="field-err">{result.errors.weight}</small>{/if}
        </label>

        <label class="field">
          <span>年龄</span>
          <input
            class="field-input nums"
            type="number"
            min="10"
            max="100"
            placeholder="例如 30"
            bind:value={profile.age}
            on:input={() => touched = { ...touched, age: true }}
            on:blur={() => touched = { ...touched, age: true }}
            aria-invalid={!!(touched.age && result.errors?.age)}
          />
          {#if touched.age && result.errors?.age}<small class="field-err">{result.errors.age}</small>{/if}
        </label>

        <label class="field">
          <span>性别</span>
          <select class="field-select" bind:value={profile.sex}>
            <option value="male">男</option>
            <option value="female">女</option>
          </select>
        </label>

        <label class="field">
          <span>活动量</span>
          <select class="field-select" bind:value={profile.activity}>
            <option value="sedentary">久坐 · 1.2</option>
            <option value="light">轻度活动 · 1.375</option>
            <option value="moderate">中度活动 · 1.55</option>
            <option value="high">高度活动 · 1.725</option>
            <option value="extreme">极高活动 · 1.9</option>
          </select>
        </label>

        <label class="field">
          <span>减脂速度</span>
          <select class="field-select" bind:value={profile.speed}>
            <option value="gentle">温和 · 每周约 0.25 kg</option>
            <option value="standard">标准 · 每周约 0.5 kg</option>
            <option value="fast">较快 · 每周约 0.75 kg</option>
          </select>
        </label>
      </div>
    </section>

    <section class="panel result-panel" aria-label="热量估算结果">
      <div class="panel-head">
        <h3 class="with-ico"><Icon name="target" size={17} />估算结果</h3>
        <span class="panel-note">蛋白质 30% · 碳水 45% · 脂肪 25%</span>
      </div>

      {#if result.ok}
        <div class="hero-metric">
          <span class="metric-label">建议每日减脂目标</span>
          <strong class="metric-big nums">{result.target} <small>kcal / 天</small></strong>
        </div>

        <div class="sub-metrics">
          <div class="sub-box">
            <span>BMR 基础代谢</span>
            <strong class="nums">{Math.round(result.bmr)} kcal</strong>
          </div>
          <div class="sub-box">
            <span>TDEE 每日总消耗</span>
            <strong class="nums">{Math.round(result.tdee)} kcal</strong>
          </div>
        </div>

        {#if result.rawMacros}
          <div class="macro-row nums">
            <div class="m-item m-pro"><span>蛋白质</span><strong>{result.rawMacros.protein} g</strong></div>
            <div class="m-item m-carb"><span>碳水</span><strong>{result.rawMacros.carbs} g</strong></div>
            <div class="m-item m-fat"><span>脂肪</span><strong>{result.rawMacros.fat} g</strong></div>
          </div>
        {/if}

        {#if result.clamped !== result.target}
          <p class="clamped-note nums">
            按同步预算 {result.clamped} kcal 计算：蛋白 {result.macros.protein}g · 碳水 {result.macros.carbs}g · 脂肪 {result.macros.fat}g
          </p>
        {/if}

        {#each result.warnings as warning}
          <p class="banner banner-warn" style="margin-top: 0.75rem;">{warning}</p>
        {/each}

        <div class="sync-area">
          <button class="btn btn-ink" type="button" on:click={() => sync()}><Icon name="refresh" size={16} />一键同步到今日搭配和一周餐单</button>
        </div>

        {#if pending}
          <div class="banner banner-ok" style="margin-top: 0.85rem;">
            <p style="margin: 0 0 0.6rem;">
              今日搭配当前 {pending.before.plan} kcal，将改为 {pending.target} kcal；一周餐单当前 {pending.before.weekly} kcal，将改为 {pending.target} kcal。
            </p>
            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
              <button class="btn btn-accent btn-sm" type="button" on:click={() => sync(true)}>确认同步</button>
              <button class="btn btn-ghost btn-sm" type="button" on:click={() => pending = null}>取消</button>
            </div>
          </div>
        {/if}

        <div aria-live="polite">
          {#if feedback?.ok}
            <div class="banner banner-ok" style="margin-top: 0.85rem;">
              <strong>同步成功</strong>
              <p class="nums" style="margin: 0.3rem 0;">
                今日搭配：{feedback.before.plan} → {feedback.target} kcal；一周餐单：{feedback.before.weekly} → {feedback.target} kcal。
              </p>
              <p class="nums" style="margin: 0 0 0.4rem;">
                蛋白质 {feedback.macros.protein}g · 碳水 {feedback.macros.carbs}g · 脂肪 {feedback.macros.fat}g
              </p>
              <a href="/#/plan" style="color: inherit; font-weight: 700;">查看今日搭配</a> ·
              <a href="/#/weekly" style="color: inherit; font-weight: 700;">查看一周餐单</a>
            </div>
          {:else if feedback?.error}
            <p class="banner banner-warn" style="margin-top: 0.85rem;">{feedback.error}</p>
          {/if}
        </div>

        <p class="formula">
          男：BMR = 10×体重(kg) + 6.25×身高(cm) − 5×年龄 + 5；女：末项为 −161。TDEE = BMR × 活动系数；减脂目标 = TDEE − 每日缺口。
        </p>
      {:else}
        <div class="empty-result">
          <p>在左侧填写身高、体重和年龄后，这里会实时计算基础代谢、总消耗和三大营养素预算。</p>
        </div>
      {/if}
    </section>
  </div>

  <AdaptiveTdee {profile} />
</main>

<style>
  .weight-action { align-self: flex-start; padding: 0.2rem 0; border: 0; background: transparent; color: var(--ink-muted); font: inherit; font-size: 0.8rem; font-weight: 400; text-align: left; cursor: pointer; }
  .weight-action:hover { color: var(--ink); }
  .sync-pill {
    display: inline-flex;
    align-items: center;
    padding: 0.25rem 0.65rem;
    border-radius: var(--radius);
    background: var(--accent-tint);
    color: var(--accent-ink);
    font-size: 0.84rem;
    font-weight: 700;
  }

  .targets-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    align-items: start;
  }

  @media (min-width: 860px) {
    .targets-grid {
      grid-template-columns: 1fr 1fr;
    }
  }

  .panel-note {
    font-size: 0.78rem;
    color: var(--ink-muted);
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.85rem;
  }

  @media (max-width: 480px) {
    .form-grid { grid-template-columns: 1fr; }
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--ink-soft);
    min-width: 0;
  }

  .field-err {
    color: var(--stamp);
    font-size: 0.78rem;
  }

  .hero-metric {
    padding: 1rem;
    border: 1px solid var(--line);
    border-left: 3px solid var(--accent);
    border-radius: var(--radius);
    background: var(--paper);
  }

  .metric-label {
    display: block;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--ink-muted);
  }

  .metric-big {
    display: block;
    margin-top: 0.2rem;
    font-size: clamp(1.75rem, 3.5vw, 2.35rem);
    line-height: 1.1;
    color: var(--ink);
  }

  .metric-big small {
    font-size: 0.9rem;
    font-weight: 400;
    color: var(--ink-soft);
  }

  .sub-metrics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
    margin-top: 0.75rem;
  }

  .sub-box {
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .sub-box span {
    display: block;
    font-size: 0.78rem;
    color: var(--ink-muted);
  }

  .sub-box strong {
    display: block;
    margin-top: 0.2rem;
    font-size: 1.05rem;
  }

  .macro-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.55rem;
    margin-top: 0.75rem;
  }

  .m-item {
    padding: 0.6rem 0.7rem;
    border-radius: var(--radius);
    border: 1px solid var(--line);
    border-top-width: 2px;
  }

  .m-pro { border-top-color: var(--indigo); }
  .m-carb { border-top-color: var(--accent); }
  .m-fat { border-top-color: var(--ochre); }

  .m-item span { display: block; font-size: 0.76rem; color: var(--ink-muted); }
  .m-item strong { display: block; margin-top: 0.15rem; font-size: 0.98rem; }

  .clamped-note {
    margin: 0.65rem 0 0;
    font-size: 0.82rem;
    color: var(--ink-soft);
  }

  .sync-area {
    margin-top: 1rem;
  }

  .formula {
    margin: 1rem 0 0;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
    font-size: 0.78rem;
    color: var(--ink-muted);
    line-height: 1.6;
  }

  .empty-result {
    padding: 1.5rem 1rem;
    border: 1px dashed var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink-soft);
    font-size: 0.88rem;
  }

  .empty-result p { margin: 0; }
</style>
