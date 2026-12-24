<script>
  import { loadSyncedTarget } from '../helper/targets.mjs';
  import { loadDishes, availableDishes, drawDish, dishAsMeal } from '../helper/dishes.mjs';
  import { onMount } from 'svelte';
  import AvoidPicker from '../component/AvoidPicker.svelte';
  import { mealConflicts } from '../helper/avoid.mjs';
  import TopBar from '../component/TopBar.svelte';
  import { CALORIE_PRESETS, TARGET_STORAGE_KEY, clampCalorieTarget, computeTotals } from '../helper/planner.mjs';
  import { WEEKLY_KEY, SLOTS, createWeekly, deserializeWeekly, serializeWeekly, generateWeek, replaceMeal, toggleLock, toggleChecked, shoppingList } from '../helper/weekly.mjs';
  let dishes = [], synced = null;
  let state = createWeekly();
  let avoid = [];
  let targetInput = '1500';
  let onlyUnbought = false, message = '', copied = false;
  const labels = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
  const preferences = [{ value: 'any', label: '不限' }, { value: 'light', label: '清淡少油' }, { value: 'protein', label: '高蛋白' }, { value: 'vegetarian', label: '偏素' }];
  const categories = ['蔬菜', '肉蛋', '主食', '水果', '调味', '其它'];
  $: list = shoppingList(state);
  $: totals = state.days.map(d => computeTotals(Object.values(d.meals)));
  $: plannedDays = state.days.filter(d => SLOTS.every(s => d.meals[s])).length;
  $: average = plannedDays ? Math.round(state.days.reduce((sum, d, i) => sum + (SLOTS.every(s => d.meals[s]) ? totals[i].calories : 0), 0) / plannedDays) : 0;
  onMount(() => {
    try { state = deserializeWeekly(localStorage.getItem(WEEKLY_KEY), localStorage.getItem(TARGET_STORAGE_KEY) || 1500); } catch { state = createWeekly(); }
    dishes = loadDishes(localStorage); synced = loadSyncedTarget(localStorage);
    targetInput = String(state.target);
  });
  function save(next) { state = next; try { localStorage.setItem(WEEKLY_KEY, serializeWeekly(state)); } catch { message = '保存失败，请检查浏览器存储设置。'; } }
  function setTarget(value) { const target = clampCalorieTarget(value); targetInput = String(target); save({ ...state, target }); }
  function changeMeal(i, slot) { const result = replaceMeal(state, i, slot, Math.random, avoid); message = result.error; if (!result.error) save(result.state); }
  function chooseDish(i, slot, id) { const dish = availableDishes(dishes, avoid).find(d => d.id === id); if (!dish || state.days[i].meals[slot]?.locked) return; const days = state.days.map((d, index) => index === i ? { ...d, meals: { ...d.meals, [slot]: dishAsMeal(dish) }, error: '' } : d); save({ ...state, days }); }
  function quantity(item) { return `${item.count} 份${item.grams !== null ? ` · 共 ${item.grams}g` : ''}`; }
  async function copyList() {
    const text = categories.map(category => {
      const items = list.filter(item => item.category === category && (!onlyUnbought || !item.checked));
      return items.length ? `【${category}】\n${items.map(item => `${item.checked ? '✓ ' : ''}${item.name} ${quantity(item)}`).join('\n')}` : '';
    }).filter(Boolean).join('\n\n');
    try { if (!navigator.clipboard?.writeText) throw Error(); await navigator.clipboard.writeText(text); }
    catch { const area = document.createElement('textarea'); area.value = text; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.appendChild(area); area.select(); const ok = document.execCommand('copy'); area.remove(); if (!ok) { message = '复制失败，请手动选择清单。'; return; } }
    copied = true; setTimeout(() => copied = false, 2000);
  }
</script>

<main class="weekly">
  <TopBar title="一周餐单" sideHref="/#/plan" sideLabel="今日搭配" />
  <header><p class="eyebrow">七天 · 三餐 · 一张清单</p><h1>把一周的吃饭安排好</h1><p>按热量上限抽取搭配，喜欢的餐次可以锁住。</p></header>
  <section class="card settings">
    <h2>搭配设置</h2>
    <div class="setting"><strong>每日热量上限 · <a href="/#/targets">热量目标计算器 →</a></strong><div class="controls" role="group" aria-label="每日热量上限档位">{#each CALORIE_PRESETS as preset}<button class="chip" class:active={state.target === preset} aria-pressed={state.target === preset} on:click={() => setTarget(preset)}>{preset}</button>{/each}<label class="custom-target">自定义 <input type="number" min="800" max="4000" bind:value={targetInput} aria-label="自定义每日热量上限" /></label><button class="chip" on:click={() => setTarget(targetInput)}>确定</button><span>kcal / 天</span></div>{#if synced !== null && state.target === synced}<p class="hint">预算来自热量目标计算器</p>{/if}</div>
    <div class="setting"><strong>口味偏好</strong><div class="controls" role="group" aria-label="口味偏好">{#each preferences as preference}<button class="chip" class:active={state.preference === preference.value} aria-pressed={state.preference === preference.value} on:click={() => save({ ...state, preference: preference.value })}>{preference.label}</button>{/each}</div><p class="hint">清淡少油：午晚餐只用煮、烤，优先低脂；高蛋白：优先蛋白质热量占比较高的搭配；偏素：午晚餐以鸡蛋代替肉类。锁定餐次保留原样。</p></div>
    <div class="setting"><strong>忌口</strong><AvoidPicker bind:avoid /></div>
    <p class="hint library-status">{#if !availableDishes(dishes, avoid).length}我的菜品库：{drawDish(dishes, avoid).error} <a href="/#/library">去菜品库 →</a>{:else}可在每天的餐次里从菜品库选菜 · <a href="/#/library">我的菜品库 →</a>{/if}</p>
    <button class="primary" on:click={() => { message = ''; save(generateWeek(state, Math.random, avoid)); }}>生成一周餐单</button>
  </section>
  {#if message}<p class="notice" role="alert">{message}</p>{/if}
  <section class="overview"><div><span>一周总览</span><strong>{plannedDays} / 7 天已安排</strong></div><div><span>完整天数平均热量</span><strong>{average} <small>kcal / 天</small></strong></div><p>热量与营养素按现有标准份量估算，仅供参考。</p></section>
  <div class="days">
    {#each state.days as day, i}
      <section class="card day"><h2 class="day-date">第 {i + 1} 天</h2>
        {#each SLOTS as slot}{#if mealConflicts(day.meals[slot], avoid).length}<p class="notice" role="alert">第 {i + 1} 天{labels[slot]}含忌口食材（{mealConflicts(day.meals[slot], avoid).join("、")}）{day.meals[slot].locked ? "，该餐已锁定" : ""}。请重新生成或换一餐。</p>{/if}{/each}
        {#if day.error}<p class="notice" role="alert">{day.error}</p>{/if}
        {#if totals[i].calories > state.target}<p class="notice" role="alert">第 {i + 1} 天当前餐单超过上限，请调整餐次或上限。</p>{/if}
        {#each SLOTS as slot}<div class="meal"><strong class="meal-label">{labels[slot]}</strong><div class="meal-content">{#if day.meals[slot]}<div class="meal-name">{day.meals[slot].name} {#if day.meals[slot].locked}<span class="locked">已锁定</span>{/if}</div><div class="meal-meta"><span>{day.meals[slot].calories} kcal</span><div class="meal-actions"><button class:locked-button={day.meals[slot].locked} aria-pressed={!!day.meals[slot].locked} aria-label={`${labels[slot]}${day.meals[slot].locked ? '，已锁定' : '，未锁定'}`} on:click={() => save(toggleLock(state, i, slot))}>{day.meals[slot].locked ? '解锁' : '锁定'}</button><button disabled={day.meals[slot].locked} on:click={() => changeMeal(i, slot)}>换一餐</button></div></div>{:else}<p class="hint">暂未安排</p>{/if}<label class="hint">从菜品库选 <select aria-label={`第 ${i + 1} 天${labels[slot]}从菜品库选`} value="" disabled={!!day.meals[slot]?.locked || !availableDishes(dishes, avoid).length} on:change={(e) => chooseDish(i, slot, e.currentTarget.value)}><option value="">选择菜品</option>{#each availableDishes(dishes, avoid) as dish}<option value={dish.id}>{dish.name} · {dish.calories} kcal</option>{/each}</select></label></div></div>{/each}
        <div class="day-total"><span>当日合计 / 上限</span><strong>{totals[i].calories} / {state.target} kcal</strong></div><div class="progress" role="progressbar" aria-label={`第 ${i + 1} 天热量占上限比例`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.min(100, Math.round(totals[i].calories / state.target * 100))}><span style={`width: ${Math.min(100, totals[i].calories / state.target * 100)}%`}></span></div>
        <p class="macros">蛋白 {totals[i].protein}g · 碳水 {totals[i].carbs}g · 脂肪 {totals[i].fat}g</p>
      </section>
    {/each}
  </div>
  <section class="card shopping"><div class="shopping-head"><div><p class="eyebrow">带着清单去买菜</p><h2>采购清单</h2></div></div><div class="shopping-controls"><label class="filter"><input type="checkbox" bind:checked={onlyUnbought} /> 只看未买</label><button class="chip" on:click={() => save({ ...state, checked: {} })}>清空勾选</button><button class="primary" disabled={!list.length} on:click={copyList}>{copied ? '已复制' : '一键复制'}</button></div>
    {#if !list.length}<p class="hint">生成餐单后，这里会自动汇总食材。</p>{:else if onlyUnbought && list.every(item => item.checked)}<p class="hint">清单上的食材都已买齐。</p>{/if}
    {#each categories as category}{#if list.some(item => item.category === category && (!onlyUnbought || !item.checked))}<section class="shopping-category"><h3>{category}</h3><div class="shopping-grid">{#each list.filter(item => item.category === category && (!onlyUnbought || !item.checked)) as item}<label class="item" class:bought={item.checked}><input type="checkbox" checked={item.checked} on:change={() => save(toggleChecked(state, item.name))} /><span>{item.name}<small>{quantity(item)}</small></span></label>{/each}</div></section>{/if}{/each}
  </section>
</main>
<style>
  .weekly{width:min(100% - 2.5rem,46rem);margin:0 auto;padding:1.25rem 0 4rem;text-align:left;--track:rgba(20,20,20,.08);--warn:#c2552d;font-variant-numeric:tabular-nums}
  @media(prefers-color-scheme:dark){.weekly{--track:rgba(243,243,239,.12);--warn:#e88460}}
  h1,h2,h3,p{margin:0} header{padding:1.5rem 0 1.1rem} h1{font-size:clamp(1.5rem,4vw,2rem);line-height:1.3} header p:last-child,.hint{color:var(--ink-soft);font-size:.82rem;line-height:1.6} .eyebrow{color:var(--green-ink);font-size:.75rem;font-weight:700;letter-spacing:.08em;margin-bottom:.35rem}
  .card{background:var(--slip);border:1px solid var(--line);border-radius:1.15rem;box-shadow:var(--shadow);padding:1.2rem;min-width:0} h2{font-size:1.1rem} .setting{margin:1rem 0}.setting>strong{display:block;margin-bottom:.45rem;font-size:.85rem;color:var(--ink-soft)}.controls,.shopping-controls{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem}.controls span{font-size:.8rem;color:var(--ink-soft)} button,input{font:inherit} button{cursor:pointer} button:disabled{opacity:.4;cursor:not-allowed}.chip{min-height:2rem;padding:0 .7rem;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--ink);font-size:.82rem;font-weight:700}.chip.active{background:var(--ink);border-color:var(--ink);color:var(--paper)}.primary{border:1px solid var(--ink);border-radius:999px;background:var(--ink);color:var(--paper);font-size:.85rem;font-weight:700;padding:.55rem 1rem}.custom-target{display:inline-flex;align-items:center;gap:.3rem;font-size:.8rem} input[type=number]{width:5rem;min-width:0;border:1px solid var(--line);border-radius:.5rem;background:var(--paper);color:var(--ink);padding:.35rem}.hint{margin-top:.45rem}.library-status{margin-bottom:1rem}
  .overview{display:flex;gap:1.5rem;align-items:center;flex-wrap:wrap;padding:1.2rem .2rem}.overview div{display:grid;gap:.15rem}.overview span,.overview p{font-size:.78rem;color:var(--ink-soft)}.overview strong{font-size:1.05rem}.overview small{font-size:.75rem}.days{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr));gap:.8rem}.day{padding:1rem 1.1rem}.day-date{font-size:.95rem;margin:0 0 .55rem}.meal{display:grid;grid-template-columns:2.5rem minmax(0,1fr);gap:.75rem;border-top:1px solid var(--line);padding:.65rem 0}.meal-label{color:var(--green-ink);font-size:.78rem;letter-spacing:.08em}.meal-content{min-width:0}.meal-name{font-size:.9rem;font-weight:700;overflow-wrap:anywhere}.locked{display:inline-block;border:1px solid var(--green);border-radius:999px;color:var(--green-ink);font-size:.68rem;padding:0 .35rem;vertical-align:middle}.meal-meta{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.35rem;color:var(--ink-soft);font-size:.75rem;margin-top:.3rem}.meal-actions{display:flex;gap:.35rem}.meal-actions button{border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--ink);padding:.15rem .55rem;font-size:.75rem}.meal-actions .locked-button{border-color:var(--green);color:var(--green-ink)}.day-total{border-top:1px solid var(--line);padding-top:.65rem;display:flex;justify-content:space-between;gap:.5rem;flex-wrap:wrap;font-size:.75rem;color:var(--ink-soft)}.day-total strong{color:var(--ink)}.progress{height:.3rem;border-radius:999px;background:var(--track);overflow:hidden;margin-top:.45rem}.progress span{display:block;height:100%;background:var(--green);border-radius:inherit}.macros{margin-top:.5rem;font-size:.72rem;color:var(--ink-soft);overflow-wrap:anywhere}.notice{color:var(--warn);font-size:.8rem;margin:.5rem 0;overflow-wrap:anywhere}
  .shopping{margin-top:1.2rem}.shopping-head{margin-bottom:.8rem}.shopping-controls{gap:.6rem}.filter{display:inline-flex;align-items:center;gap:.35rem;font-size:.82rem;margin-right:auto}.filter input,.item input{accent-color:var(--green);flex:none}.shopping-category{margin-top:1rem;min-width:0}.shopping h3{font-size:.9rem;border-bottom:1px solid var(--line);padding-bottom:.4rem}.shopping-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:.2rem .8rem}.item{display:flex;align-items:flex-start;gap:.45rem;min-width:0;padding:.5rem 0;font-size:.85rem}.item input{margin:.3rem 0 0}.item span{min-width:0;overflow-wrap:anywhere}.item small{display:block;color:var(--ink-soft);font-size:.75rem;white-space:normal;overflow-wrap:anywhere}.bought span{text-decoration:line-through;opacity:.55}
  @media(max-width:520px){.card{padding:1rem}.overview{gap:.8rem 1.2rem}.shopping-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
