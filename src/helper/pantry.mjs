import { breakfast, meat, vegetable, carbohydrate, fruit } from './data.mjs';
import { normalizeAvoid, mealConflicts } from './avoid.mjs';
import { FOOD_LIBRARY, computeTotals } from './planner.mjs';
import { SLOTS, generateWeek, replaceMeal, weeklySlotCandidates } from './weekly.mjs';

export const PANTRY_KEY = 'sancan_pantry_v1';
export const PANTRY_GROUPS = [
  { label: '早餐', items: breakfast.filter(x => x !== '鸡蛋' && x !== '玉米') },
  { label: '肉蛋', items: meat },
  { label: '蔬菜', items: vegetable },
  { label: '主食', items: carbohydrate },
  { label: '水果', items: fruit },
];
const known = new Set(PANTRY_GROUPS.flatMap(group => group.items));
const portions = Object.fromEntries(FOOD_LIBRARY.filter(x => x.category === 'sancan').map(x => [x.name, x.portion]));
const SLOT_LABEL = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
const EPS = 1e-9;

export function pantryPortion(name) { return portions[name] || '1份'; }
export function isPantryIngredient(name) { return known.has(name); }

// 份数按 0.5 步进，范围 0.5–99；其余一律视为非法。
export function parsePortions(value) {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || n < 0.5 || n > 99) return null;
  if (Math.abs(n * 2 - Math.round(n * 2)) > EPS) return null;
  return Math.round(n * 2) / 2;
}
const round1 = n => Math.round(n * 10) / 10;
export function formatPortions(n) { return String(round1(n)); }

export function normalizePantry(value) {
  const list = Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : [];
  const map = new Map();
  for (const item of list) {
    if (!item || typeof item !== 'object' || !known.has(item.name)) continue;
    const n = parsePortions(item.portions);
    if (n === null) continue;
    map.set(item.name, { name: item.name, portions: n, priority: item.priority === true });
  }
  return [...map.values()];
}
export function loadPantry(storage) {
  try {
    const raw = storage.getItem(PANTRY_KEY);
    if (raw === null || raw === undefined) return { items: [], error: '' };
    const data = JSON.parse(raw);
    if (!data || data.version !== 1 || !Array.isArray(data.items)) return { items: [], error: '冰箱记录格式无法识别，已按空库存处理。' };
    return { items: normalizePantry(data.items), error: '' };
  } catch { return { items: [], error: '本地存储不可用，冰箱食材暂时无法读取或保存。' }; }
}
export function serializePantry(items) { return JSON.stringify({ version: 1, items: normalizePantry(items) }); }
export function savePantry(storage, items) {
  try { storage.setItem(PANTRY_KEY, serializePantry(items)); return true; } catch { return false; }
}
export function upsertPantryItem(items, name, value, priority) {
  if (!known.has(name)) return { items, error: '请从食材库中选择食材。' };
  const n = parsePortions(value);
  if (n === null) return { items, error: '份数需为 0.5 的倍数，且在 0.5 到 99 之间。' };
  const list = normalizePantry(items);
  const existing = list.find(x => x.name === name);
  const next = { name, portions: n, priority: priority === undefined ? !!existing?.priority : priority === true };
  return { items: existing ? list.map(x => x.name === name ? next : x) : [...list, next], error: '' };
}
export function removePantryItem(items, name) { return normalizePantry(items).filter(x => x.name !== name); }

function stockOf(pantry, avoid) {
  const excluded = new Set(normalizeAvoid(avoid));
  const stock = new Map();
  const skipped = [];
  for (const item of normalizePantry(pantry)) {
    if (excluded.has(item.name)) { skipped.push(item.name); continue; }
    stock.set(item.name, { left: item.portions, priority: item.priority });
  }
  return { stock, skipped };
}
function mealNeeds(meal) {
  const need = new Map();
  for (const name of meal?.ingredients || []) need.set(name, (need.get(name) || 0) + 1);
  return need;
}
function consume(stock, meal) {
  for (const [name, count] of mealNeeds(meal)) {
    const s = stock.get(name);
    if (s) s.left = Math.max(0, s.left - count);
  }
}
function cloneStock(stock) { return new Map([...stock].map(([k, v]) => [k, { ...v }])); }

// 单餐与当前库存的匹配情况：已有（可从冰箱取用的份数）与缺少（仍需购买的份数）。
export function mealPantryDetail(meal, stock) {
  const have = [], missing = [];
  let priorityUsed = 0, covered = 0;
  for (const [name, count] of mealNeeds(meal)) {
    const s = stock.get(name);
    const used = s ? Math.min(s.left, count) : 0;
    covered += used;
    if (used > EPS) have.push({ name, portions: round1(used), priority: !!s.priority });
    if (s?.priority) priorityUsed += used;
    if (count - used > EPS) missing.push({ name, portions: round1(count - used) });
  }
  return { have, missing, priorityUsed, covered, missingCount: missing.length };
}
function preferenceScore(meal, preference) {
  if (preference === 'light') return -meal.fat;
  if (preference === 'protein') return meal.protein * 100 / Math.max(1, meal.calories);
  return 0;
}
function compareScore(a, b) {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > EPS) return b[i] - a[i];
  return 0;
}
function shuffled(list, random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(Math.max(0, random()) * (i + 1)));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function pickBest(pool, stock, preference, buyTypes, random, exclude) {
  let eligible = pool.filter(m => m.id !== exclude);
  if (!eligible.length) eligible = pool;
  if (!eligible.length) return null;
  let best = null, bestScore = null;
  for (const meal of shuffled(eligible, random)) {
    const d = mealPantryDetail(meal, stock);
    const newTypes = buyTypes ? d.missing.filter(x => !buyTypes.has(x.name)).length : 0;
    const tie = preference === 'light' || preference === 'protein' ? preferenceScore(meal, preference) : 0;
    // 先消耗「优先吃完」，再少买新种类，再让缺少的食材尽量少，最后看用掉的已有份数。
    const score = [d.priorityUsed, -newTypes, -d.missingCount, d.covered, tie];
    if (!best || compareScore(score, bestScore) < 0) { best = meal; bestScore = score; }
  }
  return { ...best, locked: false };
}
function dayMinimums(day, state, avoid) {
  const pending = SLOTS.filter(s => !day.meals[s]?.locked);
  return Object.fromEntries(pending.map(s => {
    const pool = weeklySlotCandidates(s, state.preference, avoid);
    return [s, pool.length ? Math.min(...pool.map(m => m.calories)) : 0];
  }));
}
function keptMeals(state, inScope) {
  const kept = [];
  state.days.forEach((day, i) => SLOTS.forEach(slot => {
    const meal = day.meals[slot];
    if (meal && (meal.locked || !inScope(i, slot))) kept.push(meal);
  }));
  return kept;
}
function detailRow(dayIndex, slot, meal, stock) {
  const d = mealPantryDetail(meal, stock);
  consume(stock, meal);
  return { dayIndex, slot, label: `第 ${dayIndex + 1} 天${SLOT_LABEL[slot]}`, meal, have: d.have, missing: d.missing };
}

export function findNextMealSlot(state) {
  for (let i = 0; i < state.days.length; i++) for (const slot of SLOTS)
    if (!state.days[i].meals[slot]?.locked) return { dayIndex: i, slot };
  return null;
}

function avoidedNote(skipped) {
  return skipped.length ? `冰箱里的 ${skipped.join('、')} 在忌口清单中，不会进入餐单，也不计入「家中已有」。` : '';
}

// 只做下一餐：替换（或填入）第一个未锁定餐次。
export function planNextMeal(state, pantry, avoid = [], random = Math.random) {
  avoid = normalizeAvoid(avoid);
  const items = normalizePantry(pantry);
  const target = findNextMealSlot(state);
  if (!target) return { state, meals: [], notes: [], error: '一周餐次都已锁定，请先解锁一餐再安排。' };
  const { dayIndex, slot } = target;
  if (!items.length) {
    const result = replaceMeal(state, dayIndex, slot, random, avoid);
    if (result.error) return { state, meals: [], notes: [], error: result.error };
    return { state: result.state, meals: [{ dayIndex, slot, label: `第 ${dayIndex + 1} 天${SLOT_LABEL[slot]}`, meal: result.state.days[dayIndex].meals[slot], have: [], missing: [] }], notes: [], error: '', target };
  }
  const { stock, skipped } = stockOf(items, avoid);
  for (const meal of keptMeals(state, (i, s) => i === dayIndex && s === slot)) consume(stock, meal);
  const day = state.days[dayIndex];
  const pool = weeklySlotCandidates(slot, state.preference, avoid);
  const notes = [avoidedNote(skipped)].filter(Boolean);
  if (!pool.length) return { state, meals: [], notes, error: `按当前忌口和口味偏好，${SLOT_LABEL[slot]}没有可选搭配。` };
  const others = SLOTS.filter(s => s !== slot).map(s => day.meals[s]).filter(Boolean);
  const missingSlots = SLOTS.filter(s => s !== slot && !day.meals[s]);
  const reserve = missingSlots.reduce((sum, s) => {
    const p = weeklySlotCandidates(s, state.preference, avoid);
    return sum + (p.length ? Math.min(...p.map(m => m.calories)) : 0);
  }, 0);
  const budget = state.target - computeTotals(others).calories - reserve;
  const choice = pickBest(pool.filter(m => m.calories <= budget), stock, state.preference, null, random, day.meals[slot]?.id);
  if (!choice) return { state, meals: [], notes, error: `第 ${dayIndex + 1} 天无法满足上限：没有符合口味偏好和剩余热量的${SLOT_LABEL[slot]}。` };
  const meals = { ...day.meals, [slot]: choice };
  const days = state.days.map((d, i) => i === dayIndex ? { meals, error: SLOTS.every(s => meals[s]) ? '' : d.error } : d);
  const row = detailRow(dayIndex, slot, choice, stock);
  return { state: { ...state, days }, meals: [row], notes, error: '', target };
}

// 安排前 N 天：只改未锁定餐次。
export function planPantryDays(state, pantry, dayCount = 7, avoid = [], random = Math.random) {
  avoid = normalizeAvoid(avoid);
  const n = Math.max(1, Math.min(7, Math.floor(Number(dayCount) || 7)));
  const items = normalizePantry(pantry);
  if (!items.length) {
    const full = generateWeek(state, random, avoid);
    const days = full.days.map((d, i) => i < n ? d : state.days[i]);
    const next = { ...state, days };
    return { state: next, meals: describePlan(next, [], avoid, n), notes: [], error: days.slice(0, n).map(d => d.error).filter(Boolean).join(' '), days: n };
  }
  const { stock, skipped } = stockOf(items, avoid);
  const inScope = i => i < n;
  for (const meal of keptMeals(state, (i) => inScope(i))) consume(stock, meal);
  const buyTypes = new Set();
  for (const meal of keptMeals(state, (i) => inScope(i))) for (const x of mealPantryDetail(meal, new Map()).missing) buyTypes.add(x.name);
  const used = new Set(state.days.flatMap(d => SLOTS.map(s => d.meals[s]).filter(m => m?.locked).map(m => m.id)));
  const errors = [];
  const days = state.days.map((day, index) => {
    if (index >= n) return day;
    const meals = {};
    for (const slot of SLOTS) if (day.meals[slot]?.locked) meals[slot] = day.meals[slot];
    const conflicts = SLOTS.filter(s => meals[s] && mealConflicts(meals[s], avoid).length);
    if (conflicts.length) {
      const error = `第 ${index + 1} 天锁定餐次含忌口：${conflicts.map(s => `${SLOT_LABEL[s]}（${mealConflicts(meals[s], avoid).join('、')}）`).join('、')}。请解锁后重新生成或换一餐。`;
      errors.push(error);
      return { meals, error };
    }
    const pending = SLOTS.filter(s => !meals[s]);
    const empty = pending.find(s => !weeklySlotCandidates(s, state.preference, avoid).length);
    if (empty && avoid.length) {
      const error = `第 ${index + 1} 天无法满足：按当前忌口（${avoid.join('、')}）和口味偏好，${SLOT_LABEL[empty]}没有可选食材或搭配。`;
      errors.push(error);
      return { meals, error };
    }
    const minima = dayMinimums({ meals: day.meals }, state, avoid);
    const lockedCalories = computeTotals(Object.values(meals)).calories;
    if (pending.some(s => !weeklySlotCandidates(s, state.preference, avoid).length) ||
      lockedCalories + pending.reduce((sum, s) => sum + minima[s], 0) > state.target) {
      const error = `第 ${index + 1} 天无法满足上限：锁定餐次及其余餐次的最低热量超过 ${state.target} kcal。`;
      errors.push(error);
      return { meals: { ...day.meals, ...meals }, error };
    }
    let remaining = state.target - lockedCalories;
    for (const [i, slot] of pending.entries()) {
      const reserve = pending.slice(i + 1).reduce((sum, s) => sum + minima[s], 0);
      const pool = weeklySlotCandidates(slot, state.preference, avoid).filter(m => m.calories <= remaining - reserve);
      const unused = pool.filter(m => !used.has(m.id));
      const choice = pickBest(unused.length ? unused : pool, stock, state.preference, buyTypes, random);
      if (!choice) { remaining = -1; break; }
      meals[slot] = choice; remaining -= choice.calories; used.add(choice.id);
      const d = mealPantryDetail(choice, stock);
      for (const x of d.missing) buyTypes.add(x.name);
      consume(stock, choice);
    }
    if (remaining < 0) {
      const error = `第 ${index + 1} 天无法满足上限：没有符合偏好和剩余热量的餐次。`;
      errors.push(error);
      return { meals, error };
    }
    return { meals, error: '' };
  });
  const next = { ...state, days };
  return { state: next, meals: describePlan(next, items, avoid, n), notes: [avoidedNote(skipped)].filter(Boolean), error: errors.join(' '), days: n };
}

// 按时间顺序把冰箱库存分配给整周餐次，得到每餐已有/缺少明细。
export function describePlan(state, pantry, avoid = [], dayCount = 7) {
  const { stock } = stockOf(pantry, avoid);
  const rows = [];
  state.days.forEach((day, i) => SLOTS.forEach(slot => {
    const meal = day.meals[slot];
    if (!meal) return;
    const row = detailRow(i, slot, meal, stock);
    if (i < dayCount) rows.push({ ...row, locked: !!meal.locked });
  }));
  return rows;
}

// 采购清单扣减：库存按整周时间顺序分配，锁定餐同样占用库存。
export function splitShoppingList(list, state, pantry, avoid = []) {
  const items = normalizePantry(pantry);
  if (!items.length) return { active: false, buy: list, have: [], skipped: [] };
  const excluded = new Set(normalizeAvoid(avoid));
  const stock = new Map(items.filter(x => !excluded.has(x.name)).map(x => [x.name, x.portions]));
  const skipped = items.filter(x => excluded.has(x.name)).map(x => x.name);
  const usedBy = new Map();
  state.days.forEach(day => SLOTS.forEach(slot => {
    for (const [name, count] of mealNeeds(day.meals[slot])) {
      const left = stock.get(name) || 0;
      const used = Math.min(left, count);
      if (used > EPS) { usedBy.set(name, (usedBy.get(name) || 0) + used); stock.set(name, left - used); }
    }
  }));
  const buy = [], have = [];
  for (const item of list) {
    const covered = Math.min(item.count, usedBy.get(item.name) || 0);
    if (covered > EPS) have.push({ ...item, covered: round1(covered), need: item.count });
    const rest = item.count - covered;
    if (rest > EPS) buy.push({ ...item, count: round1(rest), need: item.count, covered: round1(covered),
      grams: item.grams === null || item.grams === undefined ? null : round1(item.grams * rest / item.count) });
  }
  return { active: true, buy, have, skipped };
}

// 应用预览时再次核对锁定状态：预览之后新锁定的餐次也不会被覆盖。
export function applyPantryPlan(current, planned, scope) {
  const days = current.days.map((day, i) => {
    const source = planned.days[i];
    if (!source) return day;
    if (scope?.type === 'next' && i !== scope.dayIndex) return day;
    if (scope?.type === 'days' && i >= scope.days) return day;
    const meals = { ...day.meals };
    for (const slot of SLOTS) {
      if (scope?.type === 'next' && slot !== scope.slot) continue;
      if (day.meals[slot]?.locked) { meals[slot] = day.meals[slot]; continue; }
      if (source.meals[slot]) meals[slot] = { ...source.meals[slot], locked: false };
    }
    return { meals, error: source.error || '' };
  });
  return { ...current, days };
}
