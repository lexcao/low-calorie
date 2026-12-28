import test from 'node:test';
import assert from 'node:assert/strict';
import { createWeekly, generateWeek, replaceMeal, toggleLock, toggleChecked, shoppingList, serializeWeekly, deserializeWeekly, weeklyDayDate } from '../src/helper/weekly.mjs';
import { computeTotals } from '../src/helper/planner.mjs';
const random = () => 0.42;
test('生成完整三餐且每日不超上限，无法满足时说明原因', () => {
  const week = generateWeek(createWeekly(800), random);
  for (const day of week.days) { assert.equal(Object.keys(day.meals).length, 3); assert.ok(computeTotals(Object.values(day.meals)).calories <= 800); }
  const locked = toggleLock(generateWeek(createWeekly(2000), () => 0.99), 0, 'lunch');
  locked.target = 1;
  const result = generateWeek(locked, random);
  assert.match(result.days[0].error, /第 1 天无法满足上限/);
  assert.deepEqual(result.days[0].meals.lunch, locked.days[0].meals.lunch);
});
test('重新生成保留锁定餐次，替换只改变指定餐次', () => {
  let week = generateWeek(createWeekly(), random);
  week = toggleLock(week, 0, 'lunch');
  const next = generateWeek(week, () => 0.8);
  assert.deepEqual(next.days[0].meals.lunch, week.days[0].meals.lunch);
  const replaced = replaceMeal(next, 0, 'breakfast', () => 0.2);
  assert.equal(replaced.error, '');
  assert.notEqual(replaced.state.days[0].meals.breakfast.id, next.days[0].meals.breakfast.id);
  assert.deepEqual(replaced.state.days[0].meals.lunch, next.days[0].meals.lunch);
  assert.deepEqual(replaced.state.days.slice(1), next.days.slice(1));
});
test('偏好限制烹饪方法和肉类', () => {
  for (const preference of ['light', 'vegetarian', 'protein']) {
    const state = createWeekly(); state.preference = preference;
    const week = generateWeek(state, random);
    for (const day of week.days) for (const slot of ['lunch', 'dinner']) {
      const meal = day.meals[slot];
      if (preference === 'light') assert.ok(['煮', '烤'].includes(meal.cooking));
      if (preference === 'vegetarian') assert.equal(meal.meat, '鸡蛋');
    }
  }
});
test('清单合并食材和标准份量，鸡蛋归肉蛋', () => {
  const state = createWeekly();
  state.days[0].meals.breakfast = { ingredients: ['鸡蛋', '黄瓜', '黄瓜'] };
  state.days[1].meals.breakfast = { ingredients: ['黄瓜'] };
  const list = shoppingList(state);
  assert.deepEqual(list.find(x => x.name === '黄瓜'), { name: '黄瓜', category: '蔬菜', portion: '150g', count: 3, grams: 450, checked: false });
  assert.equal(list.find(x => x.name === '鸡蛋').category, '肉蛋');
});
test('勾选和序列化往返，损坏数据回退', () => {
  const state = toggleChecked(generateWeek(createWeekly(), random), '黄瓜');
  const restored = deserializeWeekly(serializeWeekly(state));
  assert.equal(restored.checked.黄瓜, true);
  assert.equal(toggleChecked(restored, '黄瓜').checked.黄瓜, false);
  assert.equal(deserializeWeekly('{坏数据', 1800).target, 1800);
  assert.equal(deserializeWeekly('{"version":1}', 1800).days.length, 7);
});
test('无法选出餐次时返回提示而不抛异常', () => {
  const state = createWeekly();
  state.target = NaN;
  const result = generateWeek(state, random);
  assert.match(result.days[0].error, /没有符合偏好和剩余热量的餐次/);
  assert.deepEqual(result.days[0].meals, {});
});

test('锁定的自定义菜快照在重新生成和存储往返后保留，解锁后可换成系统餐次', () => {
  const state = createWeekly(2000);
  const dish = { id: 'dish-snapshot', name: '收藏菜', category: '家常菜', calories: 300, protein: 20, carbs: 30, fat: 10, ingredients: ['黄瓜', '香草'], source: 'dish', portion: '1份', locked: true };
  state.days[0].meals.lunch = dish;
  const generated = generateWeek(state, random);
  assert.deepEqual(generated.days[0].meals.lunch, dish);
  const restored = deserializeWeekly(serializeWeekly(generated));
  assert.equal(restored.days[0].meals.lunch.name, '收藏菜');
  assert.equal(restored.days[0].meals.lunch.calories, 300);
  const replaced = replaceMeal(toggleLock(restored, 0, 'lunch'), 0, 'lunch', random);
  assert.equal(replaced.error, '');
  assert.notEqual(replaced.state.days[0].meals.lunch.source, 'dish');
});

test('未知系统食材仍归调味，自定义菜的未知食材归其它', () => {
  const state = createWeekly();
  state.days[0].meals.breakfast = { ingredients: ['系统未知食材'] };
  state.days[0].meals.lunch = { source: 'dish', ingredients: ['自定义未知食材', '黄瓜'] };
  const list = shoppingList(state);
  assert.equal(list.find(x => x.name === '系统未知食材').category, '调味');
  assert.equal(list.find(x => x.name === '自定义未知食材').category, '其它');
  assert.equal(list.find(x => x.name === '黄瓜').category, '蔬菜');
});


test('起始日对应七天，旧餐单缺失起始日仍保留餐次', () => {
  const old = generateWeek(createWeekly(), random);
  const loaded = deserializeWeekly(serializeWeekly(old));
  assert.equal(loaded.startDate, undefined);
  assert.equal(loaded.days[0].meals.lunch.id, old.days[0].meals.lunch.id);
  assert.equal(weeklyDayDate(loaded, 0, '2026-12-29'), '2026-12-29');
  assert.equal(weeklyDayDate(loaded, 6, '2026-12-29'), '2027-01-04');
  loaded.startDate = '2024-02-28';
  const restored = deserializeWeekly(serializeWeekly(loaded));
  assert.equal(weeklyDayDate(restored, 1, '2026-12-29'), '2024-02-29');
  assert.equal(weeklyDayDate(restored, 2, '2026-12-29'), '2024-03-01');
});
