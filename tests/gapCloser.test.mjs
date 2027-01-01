import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendGapCloser, resolveGapBudget } from '../src/helper/gapCloser.mjs';
import { FOOD_LIBRARY, round1 } from '../src/helper/planner.mjs';

const recommend = (remainingKcal, proteinGap, extra = {}) => recommendGapCloser({ remainingKcal, proteinGap, ...extra });
test('常规缺口和热量不足', () => {
  const normal = recommend(300, 35);
  assert.ok(normal.suggestions.length >= 3 && normal.suggestions.length <= 5);
  assert.ok(normal.canCloseGap && normal.suggestions.some(s => s.closesGap));
  assert.ok(normal.suggestions.every(s => s.calories <= 300));
  const tight = recommend(120, 40, { limit: 5 });
  const all = FOOD_LIBRARY.flatMap(f => [1, 0.5].map(factor => ({ id: f.id, calories: Math.round(f.calories * factor), protein: round1(f.protein * factor) }))).filter(f => f.calories > 0 && f.protein > 0);
  let max = 0;
  for (const a of all) { if (a.calories <= 120) max = Math.max(max, a.protein); for (const b of all) if (a.id !== b.id && a.calories + b.calories <= 120) max = Math.max(max, round1(a.protein + b.protein)); }
  assert.equal(tight.maxAchievableProtein, max);
  assert.ok(!tight.canCloseGap && max < 40 && tight.suggestions.every(s => s.calories <= 120));
});
test('无热量、无缺口或无目标', () => {
  assert.deepEqual(recommend(0, 20), { visible: true, canCloseGap: false, maxAchievableProtein: 0, suggestions: [], reason: 'no-calories' });
  for (const result of [recommend(100, 0), recommend(100, 20, { hasTarget: false })]) { assert.equal(result.visible, false); assert.deepEqual(result.suggestions, []); }
});
test('忌口过滤与自定义菜品', () => {
  const dish = { id: 'd', name: '自制鸡蛋白', portion: '200g', calories: 100, protein: 22, carbs: 0, fat: 0, ingredients: ['鸡蛋'] };
  const result = recommend(100, 22, { foods: [], dishes: [dish] });
  assert.equal(result.suggestions[0].items[0].source, 'dish');
  assert.equal(recommend(100, 22, { foods: [], dishes: [dish], avoid: ['鸡蛋'] }).suggestions.length, 0);
  const excluded = recommend(500, 20, { avoid: ['鸡蛋', '鸡胸肉', '虾'], limit: 5 });
  assert.ok(excluded.suggestions.every(s => s.items.every(i => !['鸡蛋', '鸡胸肉', '虾'].some(a => i.name.includes(a)))));
  const salad = FOOD_LIBRARY.find(f => f.name === '鸡胸肉轻食沙拉');
  assert.equal(recommend(500, 1, { foods: [salad], avoid: ['鸡胸肉'] }).suggestions.length, 0);
});
test('半份折算、组合和记录载荷', () => {
  const foods = [{ id: 'a', name: '甲', portion: '一份', calories: 101, protein: 21, carbs: 3, fat: 1 }, { id: 'b', name: '乙', portion: '一份', calories: 80, protein: 15, carbs: 2, fat: 2 }];
  const result = recommend(91, 18, { foods });
  const pair = result.suggestions.find(s => s.items.length === 2);
  assert.ok(pair && pair.calories <= 91);
  assert.equal(pair.items[0].factor, 0.5);
  assert.equal(pair.items[0].calories, 51);
  assert.equal(pair.items[0].protein, 10.5);
  assert.equal(pair.entries[0].calories, 101);
  assert.equal(pair.entries[0].servings, 0.5);
  assert.notEqual(pair.items[0].foodId, pair.items[1].foodId);
});
test('动态预算与固定预算', () => {
  const target = { calories: 1500, protein: 100 }, totals = { calories: 1200, protein: 70 };
  assert.deepEqual(resolveGapBudget({ target, totals, weekly: { todaySuggestion: 1600, todayBase: 1500 } }), { dynamic: true, budget: 1600, remainingKcal: 400, proteinGap: 30, note: '按本周动态建议 1600 kcal 计算，余 400 kcal' });
  assert.equal(resolveGapBudget({ target, totals: { ...totals, calories: 1700 }, weekly: { todaySuggestion: 1600, todayBase: 1500 } }).note, '按本周动态建议 1600 kcal 计算，今日热量已用完');
  assert.equal(resolveGapBudget({ target, totals, weekly: { todaySuggestion: 1500, todayBase: 1500 } }).budget, 1500);
});
