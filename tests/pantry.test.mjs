import test from 'node:test';
import assert from 'node:assert/strict';
import { createWeekly, generateWeek, replaceMeal, toggleLock, shoppingList, serializeWeekly, deserializeWeekly } from '../src/helper/weekly.mjs';
import {
  PANTRY_KEY, parsePortions, normalizePantry, loadPantry, savePantry, upsertPantryItem,
  planNextMeal, planPantryDays, splitShoppingList, applyPantryPlan, describePlan,
} from '../src/helper/pantry.mjs';

const random = () => 0.42;
const pantry = [
  { name: '鸡蛋', portions: 2, priority: false },
  { name: '花椰菜', portions: 2, priority: false },
  { name: '土豆', portions: 2, priority: true },
];
const memoryStorage = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; };
const brokenStorage = { getItem() { throw Error('denied'); }, setItem() { throw Error('denied'); } };

test('份数按 0.5 步进校验，非法数量被拒绝', () => {
  assert.equal(parsePortions('0.5'), 0.5);
  assert.equal(parsePortions(2), 2);
  for (const bad of ['', '0', '-1', '0.3', 'abc', '100', null, undefined]) assert.equal(parsePortions(bad), null, String(bad));
  const bad = upsertPantryItem([], '鸡蛋', '0.3');
  assert.match(bad.error, /0\.5 的倍数/);
  assert.deepEqual(bad.items, []);
  assert.match(upsertPantryItem([], '不存在', 1).error, /食材库/);
  const ok = upsertPantryItem([], '鸡蛋', '2', true);
  assert.deepEqual(ok.items, [{ name: '鸡蛋', portions: 2, priority: true }]);
  assert.deepEqual(normalizePantry({ version: 1, items: [{ name: '鸡蛋', portions: 1.5 }, { name: '未知', portions: 1 }, { name: '土豆', portions: -2 }] }), [{ name: '鸡蛋', portions: 1.5, priority: false }]);
});

test('独立存储键读写，存储不可用时优雅降级，不影响周餐单存储', () => {
  assert.equal(PANTRY_KEY, 'sancan_pantry_v1');
  const storage = memoryStorage();
  const week = generateWeek(createWeekly(), random);
  storage.setItem('sancan_weekly_plan_v1', serializeWeekly(week));
  assert.equal(savePantry(storage, pantry), true);
  assert.deepEqual(loadPantry(storage).items, pantry);
  assert.deepEqual(deserializeWeekly(storage.getItem('sancan_weekly_plan_v1')), week);
  assert.deepEqual(loadPantry(memoryStorage()), { items: [], error: '' });
  const broken = loadPantry(brokenStorage);
  assert.deepEqual(broken.items, []);
  assert.match(broken.error, /本地存储不可用/);
  assert.equal(savePantry(brokenStorage, pantry), false);
  const corrupt = memoryStorage();
  corrupt.setItem(PANTRY_KEY, '{bad');
  assert.match(loadPantry(corrupt).error, /本地存储不可用/);
});

test('只做下一餐：优先使用鸡蛋、花椰菜、土豆，先消耗优先吃完的土豆，并列出缺少项', () => {
  const result = planNextMeal(createWeekly(1500), pantry, [], random);
  assert.equal(result.error, '');
  assert.deepEqual(result.target, { dayIndex: 0, slot: 'breakfast' });
  // 早餐没有土豆与花椰菜，下一餐落在早餐时至少用上鸡蛋
  assert.ok(result.meals[0].have.some(x => x.name === '鸡蛋'));
  let state = createWeekly(1500);
  state.days[0].meals.breakfast = { id: 'b', name: '燕麦', ingredients: ['燕麦'], calories: 150, locked: true };
  const lunch = planNextMeal(state, pantry, [], random);
  assert.deepEqual(lunch.target, { dayIndex: 0, slot: 'lunch' });
  const row = lunch.meals[0];
  const used = row.have.map(x => x.name);
  assert.ok(used.includes('土豆'), row.meal.name);
  assert.ok(used.includes('花椰菜'), row.meal.name);
  assert.ok(row.have.find(x => x.name === '土豆').priority);
  assert.equal(row.have.length + row.missing.length >= 3, true);
  for (const m of row.missing) assert.ok(!['土豆', '花椰菜'].includes(m.name) || m.portions > 0);
});

test('安排多天先消耗优先食材，并减少需要新买的食材种类', () => {
  const planned = planPantryDays(createWeekly(1500), pantry, 7, [], random);
  assert.equal(planned.error, '');
  const normal = generateWeek(createWeekly(1500), random);
  const kinds = state => new Set(shoppingList(state).map(x => x.name)).size;
  const split = splitShoppingList(shoppingList(planned.state), planned.state, pantry, []);
  const normalSplit = splitShoppingList(shoppingList(normal), normal, pantry, []);
  assert.ok(split.buy.length <= normalSplit.buy.length, `${split.buy.length} vs ${normalSplit.buy.length}`);
  assert.ok(kinds(planned.state) <= kinds(normal) + 1);
  const potatoRows = planned.meals.filter(r => r.have.some(h => h.name === '土豆'));
  assert.equal(potatoRows.reduce((s, r) => s + r.have.find(h => h.name === '土豆').portions, 0), 2);
  for (const day of planned.state.days) assert.ok(day.meals.breakfast && day.meals.lunch && day.meals.dinner);
});

test('采购清单扣减：库存 2 份、需要 5 份时还需购买 3 份；替换或重新生成后同步', () => {
  const state = createWeekly(1500);
  const meal = { id: 'x', name: '鸡蛋', ingredients: ['鸡蛋'], calories: 100, locked: false };
  for (let i = 0; i < 5; i++) state.days[i].meals.breakfast = { ...meal };
  const stock = [{ name: '鸡蛋', portions: 2, priority: false }];
  let split = splitShoppingList(shoppingList(state), state, stock, []);
  assert.equal(split.active, true);
  assert.equal(split.buy.find(x => x.name === '鸡蛋').count, 3);
  assert.equal(split.have.find(x => x.name === '鸡蛋').covered, 2);

  // 换成不含鸡蛋的早餐后同步
  const changed = { ...state, days: state.days.map((d, i) => i < 4 ? { ...d, meals: { ...d.meals, breakfast: { id: 'y', name: '燕麦', ingredients: ['燕麦'], calories: 150 } } } : d) };
  split = splitShoppingList(shoppingList(changed), changed, stock, []);
  assert.equal(split.buy.find(x => x.name === '鸡蛋'), undefined); // 需要 1 份，家中 2 份足够
  assert.equal(split.have.find(x => x.name === '鸡蛋').covered, 1);
  assert.equal(split.buy.find(x => x.name === '燕麦').count, 4);

  // 重新生成后按新餐单重新计算
  const regen = generateWeek(state, () => 0.9);
  split = splitShoppingList(shoppingList(regen), regen, stock, []);
  const need = shoppingList(regen).find(x => x.name === '鸡蛋')?.count || 0;
  const buy = split.buy.find(x => x.name === '鸡蛋')?.count || 0;
  const have = split.have.find(x => x.name === '鸡蛋')?.covered || 0;
  assert.equal(buy + have, need);
  assert.equal(have, Math.min(2, need));

  // 半份库存
  split = splitShoppingList(shoppingList(state), state, [{ name: '鸡蛋', portions: 0.5 }], []);
  assert.equal(split.buy.find(x => x.name === '鸡蛋').count, 4.5);
});

test('含忌口的库存食材不进入餐单，并说明原因，也不计入家中已有', () => {
  const stock = [...pantry, { name: '虾', portions: 3, priority: true }];
  const result = planPantryDays(createWeekly(1500), stock, 7, ['虾'], random);
  for (const day of result.state.days) for (const slot of ['lunch', 'dinner']) assert.notEqual(day.meals[slot]?.meat, '虾');
  assert.match(result.notes.join(''), /虾.*忌口/);
  const next = planNextMeal(createWeekly(1500), stock, ['虾'], random);
  assert.match(next.notes.join(''), /虾/);
  const split = splitShoppingList(shoppingList(result.state), result.state, stock, ['虾']);
  assert.deepEqual(split.skipped, ['虾']);
  assert.ok(!split.have.some(x => x.name === '虾'));
});

test('锁定餐次在预览与应用时都保持不变', () => {
  let state = generateWeek(createWeekly(1500), random);
  state = toggleLock(state, 0, 'lunch');
  state = toggleLock(state, 1, 'dinner');
  const lockedLunch = state.days[0].meals.lunch;
  const lockedDinner = state.days[1].meals.dinner;
  const planned = planPantryDays(state, pantry, 7, [], () => 0.77);
  assert.deepEqual(planned.state.days[0].meals.lunch, lockedLunch);
  assert.deepEqual(planned.state.days[1].meals.dinner, lockedDinner);
  // 预览之后用户又锁定了第 2 天早餐，应用时也不能覆盖
  const later = toggleLock(state, 2, 'breakfast');
  const applied = applyPantryPlan(later, planned.state, { type: 'days', days: 7 });
  assert.deepEqual(applied.days[0].meals.lunch, lockedLunch);
  assert.deepEqual(applied.days[1].meals.dinner, lockedDinner);
  assert.deepEqual(applied.days[2].meals.breakfast, later.days[2].meals.breakfast);

  const next = planNextMeal(state, pantry, [], random);
  assert.deepEqual(next.target, { dayIndex: 0, slot: 'breakfast' });
  const appliedNext = applyPantryPlan(state, next.state, { type: 'next', ...next.target });
  assert.deepEqual(appliedNext.days[0].meals.lunch, lockedLunch);
  assert.deepEqual(appliedNext.days.slice(1), state.days.slice(1));
});

test('安排 N 天不改动之后的天数，下一餐跳过锁定餐', () => {
  let state = generateWeek(createWeekly(1500), random);
  const planned = planPantryDays(state, pantry, 2, [], () => 0.1);
  assert.deepEqual(planned.state.days.slice(2), state.days.slice(2));
  state = toggleLock(state, 0, 'breakfast');
  assert.deepEqual(planNextMeal(state, pantry, [], random).target, { dayIndex: 0, slot: 'lunch' });
  let all = state;
  for (let i = 0; i < 7; i++) for (const s of ['breakfast', 'lunch', 'dinner']) if (!all.days[i].meals[s].locked) all = toggleLock(all, i, s);
  assert.match(planNextMeal(all, pantry, [], random).error, /都已锁定/);
});

test('空库存时生成、换餐与采购清单与原逻辑完全一致', () => {
  const a = generateWeek(createWeekly(1500), random);
  const b = planPantryDays(createWeekly(1500), [], 7, [], random);
  assert.deepEqual(b.state, a);
  const r1 = replaceMeal(a, 0, 'breakfast', () => 0.3);
  const r2 = planNextMeal(a, [], [], () => 0.3);
  assert.equal(r2.target.slot, 'breakfast');
  assert.deepEqual(r2.state, r1.state);
  const split = splitShoppingList(shoppingList(a), a, [], []);
  assert.equal(split.active, false);
  assert.deepEqual(split.buy, shoppingList(a));
  assert.deepEqual(describePlan(a, [], []), describePlan(a, [], []).map(r => ({ ...r })));
});

test('每日热量上限与口味偏好仍然生效', () => {
  const state = createWeekly(1100);
  state.preference = 'vegetarian';
  const planned = planPantryDays(state, [...pantry, { name: '牛排', portions: 3, priority: true }], 7, [], random);
  const { computeTotals } = globalThis.__planner || {};
  for (const day of planned.state.days) {
    for (const slot of ['lunch', 'dinner']) if (day.meals[slot]) assert.equal(day.meals[slot].meat, '鸡蛋');
  }
  const tight = planPantryDays(createWeekly(800), pantry, 7, [], random);
  for (const day of tight.state.days) {
    const total = Object.values(day.meals).reduce((s, m) => s + m.calories, 0);
    if (!day.error) assert.ok(total <= 800, String(total));
  }
});
