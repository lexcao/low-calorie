<script>
  import { onMount, tick } from 'svelte';
  import TopBar from '../component/TopBar.svelte';
  import Icon from '../component/Icon.svelte';
  import { AVOID_GROUPS, loadAvoid } from '../helper/avoid.mjs';
  import { DISH_CATEGORIES, loadDishes, saveDishes, upsertDish, deleteDish, dishConflicts } from '../helper/dishes.mjs';
  import { MEAL_SLOTS, addEntryToPlan, loadPlanFromStorage, savePlanToStorage, FOOD_LIBRARY, FOOD_CATEGORIES } from '../helper/planner.mjs';
  import { computeRecipe, recipeToDish, canUseGrams, portionGrams, OIL_METHODS } from '../helper/recipe.mjs';

  const known = [...new Set(AVOID_GROUPS.flatMap(g => g.items))];
  const empty = () => ({ name: '', category: '家常菜', calories: '', protein: '', carbs: '', fat: '', ingredients: [] });
  let nameInput;
  let form = empty(), other = '', dishes = [], avoid = [], error = '', message = '', slot = 'lunch', deleting = '', openDish = '', formOpen = false;

  onMount(() => {
    dishes = loadDishes(localStorage);
    avoid = loadAvoid(localStorage);
  });

  function submit() {
    const result = upsertDish(dishes, { ...form, ingredients: [...form.ingredients, ...other.split(/[、,，]/)] });
    if (!result.ok) { error = result.error; return; }
    if (!saveDishes(localStorage, result.dishes)) { error = '保存失败，请检查浏览器存储设置。'; return; }
    dishes = result.dishes;
    form = empty();
    other = '';
    error = '';
    message = '菜品已保存。';
    formOpen = false;
  }

  async function edit(d) {
    openDish = '';
    deleting = '';
    form = { ...d, ingredients: d.ingredients.filter(x => known.includes(x)) };
    other = d.ingredients.filter(x => !known.includes(x)).join('、');
    error = '';
    formOpen = true;
    await tick();
    nameInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    nameInput.focus({ preventScroll: true });
  }

  function remove(id) {
    if (deleting !== id) { deleting = id; return; }
    const next = deleteDish(dishes, id);
    if (saveDishes(localStorage, next)) {
      dishes = next;
      deleting = '';
      openDish = '';
      message = '菜品已删除。';
    } else {
      error = '删除失败，请检查浏览器存储设置。';
    }
  }

  function add(d) {
    if (dishConflicts(d, loadAvoid(localStorage)).length) return;
    const p = addEntryToPlan(loadPlanFromStorage(localStorage), d, slot);
    message = savePlanToStorage(localStorage, p) ? `已将${d.name}加入今日搭配。` : '保存失败，请检查浏览器存储设置。';
  }

  let recipeOpen = false, rcSeq = 0;
  const libRow = () => ({ key: ++rcSeq, kind: 'food', foodId: '', amount: '', unit: '份' });
  const customRow = () => ({ key: ++rcSeq, kind: 'custom', name: '', calories: '', protein: '', carbs: '', fat: '' });
  let rcRows = [libRow()], rcOil = 'none', rcOilGrams = '', rcServings = '2';
  let rcName = '', rcCategory = '家常菜', rcError = '';
  const foodById = new Map(FOOD_LIBRARY.map(f => [f.id, f]));
  const foodGroups = FOOD_CATEGORIES.map(c => ({ ...c, foods: FOOD_LIBRARY.filter(f => f.category === c.id) }));

  $: rcItems = rcRows.map(r => r.kind === 'custom' ? r : { food: foodById.get(r.foodId) || null, amount: r.amount, unit: r.unit });
  $: rcOilInput = rcOil === 'grams' ? { mode: 'grams', grams: rcOilGrams } : rcOil === 'none' ? null : { mode: 'method', method: rcOil };
  $: rcResult = computeRecipe({ items: rcItems, oil: rcOilInput, servings: rcServings });
  $: rcStarted = rcRows.some(r => r.kind === 'custom' ? (r.name || r.calories) : r.foodId);

  const isMlPortion = (portion) => /\d\s*(ml|毫升)/i.test(String(portion || ''));
  const rowFood = (row) => row.kind === 'food' ? foodById.get(row.foodId) : null;
  function pickFood(row) {
    const food = foodById.get(row.foodId);
    if (row.unit === '克' && food && !canUseGrams(food)) row.unit = '份';
    rcRows = rcRows;
  }
  function removeRow(key) { rcRows = rcRows.filter(r => r.key !== key); if (!rcRows.length) rcRows = [libRow()]; }
  function fmt(n) { return Number.isInteger(n) ? String(n) : n.toFixed(1); }

  function saveRecipe() {
    rcError = '';
    const dish = recipeToDish(rcResult, { name: rcName, category: rcCategory });
    if (!dish.ok) { rcError = dish.error; return; }
    const result = upsertDish(dishes, dish.item);
    if (!result.ok) { rcError = result.error; return; }
    if (!saveDishes(localStorage, result.dishes)) { rcError = '保存失败，请检查浏览器存储设置。'; return; }
    dishes = result.dishes;
    message = '已把「' + dish.item.name + '」按每份 ' + dish.item.calories + ' kcal 存入菜品库。';
    rcRows = [libRow()]; rcOil = 'none'; rcOilGrams = ''; rcServings = '2'; rcName = ''; rcCategory = '家常菜';
    recipeOpen = false;
  }
</script>

<main class="workbench">
  <TopBar title="我的菜品库" sideHref="/#/targets" sideLabel="热量目标" />

  <div class="page-head">
    <div>
      <h2 class="page-title">我的菜品库</h2>
    </div>
    <span class="count-tag nums">已存 {dishes.length} 道</span>
  </div>

    {#if (!formOpen && !form.id) || !recipeOpen}
      <p class="lib-new">
        {#if !formOpen && !form.id}<button type="button" class="btn btn-ghost btn-sm" aria-expanded="false" on:click={async () => { formOpen = true; await tick(); nameInput && nameInput.focus(); }}><Icon name="plus" size={15} />新增菜品</button>{/if}
        {#if !recipeOpen}<button type="button" class="btn btn-ghost btn-sm" aria-expanded="false" aria-controls="recipe-calc" on:click={() => { recipeOpen = true; rcError = ''; }}>按食材算一份</button>{/if}
      </p>
    {/if}
  {#if recipeOpen}
  <section class="panel rc" id="recipe-calc" aria-label="按食材算一份">
    <div class="panel-head">
      <h3>按食材算一份</h3>
      <button class="btn btn-ghost btn-sm" type="button" on:click={() => { recipeOpen = false; rcError = ''; }}>收起</button>
    </div>
    <p class="rc-lead">把一锅菜用到的食材和用量列出来，按份数算出每份营养，再存进菜品库。</p>

    <div class="rc-rows">
      {#each rcRows as row, i (row.key)}
        <div class="rc-row" class:is-custom={row.kind === 'custom'}>
          {#if row.kind === 'food'}
            <label class="field rc-food-field">
              <span>食材 {i + 1}</span>
              <select class="field-select rc-food" bind:value={row.foodId} on:change={() => pickFood(row)}>
                <option value="">选择食材</option>
                {#each foodGroups as g}
                  <optgroup label={g.label}>
                    {#each g.foods as f}<option value={f.id}>{f.name}（{f.portion}）</option>{/each}
                  </optgroup>
                {/each}
              </select>
            </label>
            <label class="field rc-amount-field">
              <span>用量</span>
              <input class="field-input nums rc-amount" type="number" min="0" step="any" inputmode="decimal" bind:value={row.amount} />
            </label>
            <label class="field rc-unit-field">
              <span>单位</span>
              <select class="field-select rc-unit" bind:value={row.unit}>
                <option value="份">份</option>
                <option value="克" disabled={!!rowFood(row) && !canUseGrams(rowFood(row))}>克</option>
              </select>
            </label>
          {:else}
            <label class="field rc-food-field">
              <span>其他食材 {i + 1}</span>
              <input class="field-input rc-name" bind:value={row.name} maxlength="32" placeholder="例如 生抽" />
            </label>
            <div class="rc-macros">
              <label class="field"><span>热量 kcal</span><input class="field-input nums rc-cal" type="number" min="0" step="any" inputmode="decimal" bind:value={row.calories} /></label>
              <label class="field"><span>蛋白 g</span><input class="field-input nums rc-protein" type="number" min="0" step="any" inputmode="decimal" bind:value={row.protein} /></label>
              <label class="field"><span>碳水 g</span><input class="field-input nums rc-carbs" type="number" min="0" step="any" inputmode="decimal" bind:value={row.carbs} /></label>
              <label class="field"><span>脂肪 g</span><input class="field-input nums rc-fat" type="number" min="0" step="any" inputmode="decimal" bind:value={row.fat} /></label>
            </div>
          {/if}
          <button type="button" class="rc-del" aria-label={'删除第 ' + (i + 1) + ' 行'} on:click={() => removeRow(row.key)}><Icon name="trash" size={15} /></button>
          {#if row.kind === 'food' && rowFood(row) && !canUseGrams(rowFood(row))}
            <p class="rc-hint">「{rowFood(row).name}」的份量（{rowFood(row).portion}）没有克数，请按份填写。</p>
          {:else if row.kind === 'food' && rowFood(row) && row.unit === '克'}
            <p class="rc-hint">1 份 = {portionGrams(rowFood(row).portion)}{isMlPortion(rowFood(row).portion) ? 'ml，按 1 ml ≈ 1 g 换算' : 'g'}</p>
          {/if}
        </div>
      {/each}
    </div>
    <p class="rc-add">
      <button type="button" class="btn btn-ghost btn-sm" on:click={() => rcRows = [...rcRows, libRow()]}><Icon name="plus" size={14} />加一种食材</button>
      <button type="button" class="btn btn-ghost btn-sm" on:click={() => rcRows = [...rcRows, customRow()]}><Icon name="plus" size={14} />其他食材</button>
    </p>

    <div class="rc-opts">
      <label class="field">
        <span>烹饪用油（可选）</span>
        <select class="field-select" id="rc-oil" bind:value={rcOil}>
          <option value="none">不计</option>
          {#each OIL_METHODS as m}<option value={m}>{m}</option>{/each}
          <option value="grams">按克数填写</option>
        </select>
      </label>
      {#if rcOil === 'grams'}
        <label class="field">
          <span>用油 g</span>
          <input class="field-input nums" id="rc-oil-grams" type="number" min="0" max="500" step="any" inputmode="decimal" bind:value={rcOilGrams} />
        </label>
      {/if}
      <label class="field">
        <span>一共几份</span>
        <input class="field-input nums" id="rc-servings" type="number" min="1" step="0.5" inputmode="decimal" bind:value={rcServings} />
      </label>
    </div>

    <div class="rc-result" aria-live="polite">
      {#if rcResult.ok}
        <div class="rc-line">
          <span class="rc-k">整锅合计</span>
          <span class="nums">{fmt(rcResult.total.calories)} kcal · 蛋白 {fmt(rcResult.total.protein)}g · 碳水 {fmt(rcResult.total.carbs)}g · 脂肪 {fmt(rcResult.total.fat)}g</span>
        </div>
        <div class="rc-line rc-per">
          <span class="rc-k">每份营养</span>
          <span class="nums"><strong>{fmt(rcResult.perServing.calories)}</strong> kcal · 蛋白 {fmt(rcResult.perServing.protein)}g · 碳水 {fmt(rcResult.perServing.carbs)}g · 脂肪 {fmt(rcResult.perServing.fat)}g</span>
        </div>
        {#each rcResult.notes as n}<p class="rc-hint">{n}</p>{/each}
      {:else if rcStarted}
        <p class="rc-hint rc-warn">{rcResult.error}</p>
      {:else}
        <p class="rc-hint">选好食材并填用量后，这里会显示整锅合计与每份营养。</p>
      {/if}
    </div>

    <form class="rc-save" on:submit|preventDefault={saveRecipe}>
      <label class="field rc-save-name">
        <span>菜名</span>
        <input class="field-input" id="rc-dish-name" bind:value={rcName} maxlength="32" placeholder="例如 西兰花炒鸡胸" />
      </label>
      <label class="field">
        <span>分类</span>
        <select class="field-select" id="rc-dish-cat" bind:value={rcCategory}>
          {#each DISH_CATEGORIES as cat}<option>{cat}</option>{/each}
        </select>
      </label>
      <button class="btn btn-ink" type="submit" disabled={!rcResult.ok}><Icon name="check" size={16} />保存到我的菜品库</button>
    </form>
    {#if rcError}<p class="banner banner-warn" role="alert" style="margin-top: 0.75rem;">{rcError}</p>{/if}
  </section>
  {/if}

  <div class="lib-grid" class:is-single={!formOpen && !form.id}>
    {#if formOpen || form.id}
    <section class="panel lib-form" aria-label="新增或编辑菜品">
      <div class="panel-head">
        <h3 class="with-ico"><Icon name={form.id ? "pencil" : "plus"} size={17} />{form.id ? '编辑菜品' : '新增菜品'}</h3>
        <button class="btn btn-ghost btn-sm" type="button" on:click={() => { form = empty(); other = ''; error = ''; formOpen = false; }}>{form.id ? '取消编辑' : '收起'}</button>
      </div>

      <form on:submit|preventDefault={submit}>
        <div class="form-grid">
          <label class="field field-span2">
            <span>名称</span>
            <input class="field-input" bind:this={nameInput} bind:value={form.name} maxlength="32" placeholder="例如 番茄滑蛋鸡胸" />
          </label>
          <label class="field">
            <span>分类</span>
            <select class="field-select" bind:value={form.category}>
              {#each DISH_CATEGORIES as cat}<option>{cat}</option>{/each}
            </select>
          </label>
          <label class="field">
            <span>热量 kcal</span>
            <input class="field-input nums" type="number" bind:value={form.calories} min="1" max="5000" />
          </label>
          <label class="field">
            <span>蛋白质 g</span>
            <input class="field-input nums" type="number" bind:value={form.protein} min="0" max="500" step="any" />
          </label>
          <label class="field">
            <span>碳水 g</span>
            <input class="field-input nums" type="number" bind:value={form.carbs} min="0" max="500" step="any" />
          </label>
          <label class="field">
            <span>脂肪 g</span>
            <input class="field-input nums" type="number" bind:value={form.fat} min="0" max="500" step="any" />
          </label>
        </div>

        <fieldset class="ing-set">
          <legend>主要食材（可多选，用于忌口过滤）</legend>
          <div class="ing-chips">
            {#each known as item}
              <label class="ing-chip" class:is-checked={form.ingredients.includes(item)}>
                <input type="checkbox" value={item} bind:group={form.ingredients} />
                <span>{item}</span>
              </label>
            {/each}
          </div>
        </fieldset>

        <label class="field">
          <span>其它食材（用顿号或逗号分隔）</span>
          <input class="field-input" bind:value={other} placeholder="例如 番茄、生菜" />
        </label>

        {#if error}
          <p class="banner banner-warn" role="alert" style="margin-top: 0.75rem;">{error}</p>
        {/if}

        <div class="form-foot">
          <button class="btn btn-ink" type="submit"><Icon name="check" size={16} />保存菜品</button>
        </div>
      </form>
    </section>
    {/if}

    <section class="panel" aria-label="已保存的菜品列表">
      <div class="panel-head">
        <h3 class="with-ico"><Icon name="book" size={17} />已保存的菜</h3>
        <label class="slot-inline">
          <span>加入餐次</span>
          <select class="field-select" bind:value={slot}>
            {#each MEAL_SLOTS as s}<option value={s.id}>{s.label}</option>{/each}
          </select>
        </label>
      </div>

      <div aria-live="polite">
        {#if message}
          <p class="banner banner-ok" style="margin-bottom: 0.85rem;">{message}</p>
        {/if}
      </div>

      {#if !dishes.length}
        <div class="empty-box">
          <p>菜品库还是空的。在左侧添加第一道常吃菜，之后就能一键抽签或加入今日搭配。</p>
        </div>
      {:else}
        <div class="dish-list">
          {#each dishes as dish}
            <article class="dish-row">
              <div class="dish-top">
                <div class="dish-name">
                  <strong>{dish.name}</strong>
                </div>
                <span class="dish-kcal nums">{dish.calories} kcal</span>
              </div>
              {#if openDish === dish.id}
                <p class="dish-meta nums">蛋白 {dish.protein}g · 碳水 {dish.carbs}g · 脂肪 {dish.fat}g</p>
                <p class="dish-ing">主要食材：{dish.ingredients.join('、') || '未填写'}</p>
              {/if}
              {#if dishConflicts(dish, avoid).length}
                <p class="dish-conflict">含忌口：{dishConflicts(dish, avoid).join('、')}</p>
              {/if}
              <div class="dish-acts">
                <button class="btn btn-ghost btn-sm" type="button" disabled={dishConflicts(dish, avoid).length > 0} on:click={() => add(dish)}><Icon name="plus" size={14} />加入今日搭配</button>
                <button class="btn btn-ghost btn-sm" type="button" aria-expanded={openDish === dish.id} aria-label={dish.name + '更多操作'} on:click={() => { openDish = openDish === dish.id ? '' : dish.id; deleting = ''; }}>更多</button>
                {#if openDish === dish.id}
                <button class="btn btn-ghost btn-sm" type="button" on:click={() => edit(dish)}><Icon name="pencil" size={14} />编辑</button>
                <button class="btn btn-ghost btn-sm" class:delete-confirm={deleting === dish.id} type="button" on:click={() => remove(dish.id)}><Icon name="trash" size={14} />{deleting === dish.id ? '确认删除' : '删除'}</button>
                {#if deleting === dish.id}
                  <button class="btn btn-ghost btn-sm" type="button" on:click={() => deleting = ''}>取消</button>
                {/if}
                {/if}
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </section>
  </div>
</main>

<style>
  .count-tag {
    padding: 0.2rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .lib-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    align-items: start;
  }

  @media (min-width: 880px) {
    .lib-grid {
      grid-template-columns: 1.05fr 0.95fr;
    }
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .field-span2 { grid-column: span 2; }

  @media (max-width: 520px) {
    .form-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .field-span2 { grid-column: span 2; }
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--ink-soft);
    min-width: 0;
  }

  .ing-set {
    border: 0;
    padding: 0;
    margin: 1rem 0 0.85rem;
    min-width: 0;
  }

  .ing-set legend {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--ink-soft);
    margin-bottom: 0.45rem;
  }

  .ing-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .ing-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    padding: 0.22rem 0.52rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    font-size: 0.8rem;
    color: var(--ink-soft);
    cursor: pointer;
  }

  .ing-chip.is-checked {
    border-color: var(--accent);
    background: var(--accent-tint);
    color: var(--accent-ink);
    font-weight: 700;
  }

  .ing-chip input { margin: 0; accent-color: var(--accent); }

  .form-foot { margin-top: 1rem; }

  .slot-inline {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .slot-inline .field-select {
    width: auto;
    min-height: 2rem;
    padding: 0.2rem 0.5rem;
    font-size: 0.82rem;
  }

  .empty-box {
    padding: 1.25rem 1rem;
    border: 1px dashed var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink-soft);
    font-size: 0.88rem;
  }

  .empty-box p { margin: 0; }

  .dish-list {
    display: flex;
    flex-direction: column;
  }

  .dish-row {
    padding: 0.85rem 0;
    border-bottom: 1px solid var(--line);
    overflow-wrap: anywhere;
  }

  .dish-row:first-child { padding-top: 0; }
  .dish-row:last-child { border-bottom: 0; padding-bottom: 0; }

  .dish-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .dish-name {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .cat-tag {
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.08rem 0.4rem;
    border-radius: 2px;
    background: var(--surface-alt);
    color: var(--ink-soft);
  }

  .dish-kcal {
    font-weight: 700;
    font-size: 0.92rem;
    color: var(--accent-ink);
    white-space: nowrap;
  }

  .dish-meta, .dish-ing {
    margin: 0.25rem 0 0;
    font-size: 0.82rem;
    color: var(--ink-soft);
  }

  .dish-conflict {
    margin: 0.3rem 0 0;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--stamp);
  }

  .dish-acts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin-top: 0.6rem;
  }


  .delete-confirm { color: var(--stamp); }
  .lib-new { margin: 0 0 1.4rem; }
  .lib-form { margin-bottom: 2rem; animation: fold-in 180ms var(--ease); }
  @keyframes fold-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .lib-form { animation: none; } }
  .dish-meta, .dish-ing { animation: fold-in 180ms var(--ease); }
  .lib-grid.is-single { grid-template-columns: 1fr !important; max-width: 40rem; }

  .lib-new { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .rc { margin-bottom: 1.5rem; animation: fold-in 180ms var(--ease); }
  .rc-lead { margin: -0.2rem 0 0.9rem; font-size: 0.86rem; color: var(--ink-soft); }
  .rc-rows { display: flex; flex-direction: column; }
  .rc-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 6.5rem 5.5rem 2.25rem;
    gap: 0.5rem 0.6rem;
    align-items: end;
    padding: 0.7rem 0;
    border-top: 1px solid var(--line);
  }
  .rc-row.is-custom { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) 2.25rem; }
  .rc-macros { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.5rem; }
  .rc-del {
    display: inline-flex; align-items: center; justify-content: center;
    width: 2.25rem; height: 2.4rem; border: 0; background: transparent;
    color: var(--ink-muted); cursor: pointer; border-radius: var(--radius);
  }
  .rc-del:hover { color: var(--stamp); background: var(--surface-alt); }
  .rc-hint { grid-column: 1 / -1; margin: 0; font-size: 0.78rem; color: var(--ink-muted); }
  .rc-warn { color: var(--stamp); }
  .rc-add { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0.4rem 0 1rem; padding-top: 0.7rem; border-top: 1px solid var(--line); }
  .rc-opts { display: grid; grid-template-columns: repeat(3, minmax(0, 11rem)); gap: 0.6rem; }
  .rc-result { margin-top: 1rem; padding: 0.75rem 0.9rem; background: var(--paper); border-radius: var(--radius); }
  .rc-line { display: flex; flex-wrap: wrap; gap: 0.2rem 0.8rem; font-size: 0.88rem; color: var(--ink-soft); }
  .rc-line + .rc-line { margin-top: 0.3rem; }
  .rc-k { min-width: 4.5rem; font-weight: 700; color: var(--ink); }
  .rc-per { color: var(--ink); }
  .rc-per strong { font-size: 1.15rem; color: var(--accent-ink); }
  .rc-result .rc-hint { margin-top: 0.35rem; }
  .rc-save { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 0.8fr) auto; gap: 0.6rem; align-items: end; margin-top: 1rem; }
  @media (max-width: 560px) {
    .rc-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 2.25rem; }
    .rc-food-field { grid-column: 1 / 3; }
    .rc-row .rc-del { grid-column: 3; grid-row: 1; }
    .rc-row.is-custom { grid-template-columns: minmax(0, 1fr) 2.25rem; }
    .rc-row.is-custom .rc-macros { grid-column: 1 / -1; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rc-opts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rc-save { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    .rc-save .btn { grid-column: 1 / -1; justify-content: center; }
  }
</style>
