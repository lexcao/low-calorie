import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AVOID_KEY, AVOID_GROUPS, loadAvoid, saveAvoid, drawMeal, drawDay, drawWeek, mealConflicts } from '../src/helper/avoid.mjs';
import { vegetable } from '../src/helper/data.mjs';
import { createWeekly, generateWeek, replaceMeal, SLOTS } from '../src/helper/weekly.mjs';

const storage = () => { const data = {}; return { getItem: k => data[k] ?? null, setItem: (k,v) => { data[k] = v; } }; };
const seeded = (seed = 42) => { let n = seed; return () => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296); };
test('忌口存取与容错', () => {
  const s = storage(); s.setItem(AVOID_KEY, '{'); assert.deepEqual(loadAvoid(s), []);
  s.setItem(AVOID_KEY, '{}'); assert.deepEqual(loadAvoid(s), []);
  s.setItem(AVOID_KEY, JSON.stringify(['虾', '不存在', '虾'])); assert.deepEqual(loadAvoid(s), ['虾']);
  saveAvoid(s, ['鸡蛋', '未知']); assert.deepEqual(loadAvoid(s), ['鸡蛋']);
  assert.equal(new Set(AVOID_GROUPS.flatMap(g => g.items)).size, AVOID_GROUPS.flatMap(g => g.items).length);
});
test('抽签避开忌口并说明不可行原因', () => {
  const avoid = ['虾', '鸡蛋', '玉米', '黄瓜']; const random = seeded();
  for (let i = 0; i < 100; i++) {
    const { meal } = drawMeal(avoid, random); assert.ok(!Object.values(meal).some(x => avoid.includes(x)));
    const { day } = drawDay(avoid, random); assert.ok(!avoid.includes(day.breakfast));
    for (const m of [day.lunch, day.dinner]) assert.ok(!Object.values(m).some(x => avoid.includes(x)));
  }
  assert.match(drawMeal(vegetable).error, /蔬菜.*黄瓜/);
  assert.match(drawDay(vegetable).error, /蔬菜.*黄瓜/);
});
test('一周生成和换餐遵守忌口并说明失败原因', () => {
  const avoid = ['虾', '鸡蛋', '玉米']; const state = generateWeek(createWeekly(), seeded(), avoid);
  for (const day of state.days) for (const slot of SLOTS) assert.deepEqual(mealConflicts(day.meals[slot], avoid), []);
  const result = replaceMeal(state, 0, 'lunch', seeded(), avoid); assert.equal(result.error, ''); assert.deepEqual(mealConflicts(result.state.days[0].meals.lunch, avoid), []);
  assert.match(generateWeek(createWeekly(), seeded(), vegetable).days[0].error, /忌口.*没有可选/);
  assert.match(replaceMeal(state, 0, 'lunch', seeded(), vegetable).error, /忌口.*没有可选/);
  const highCalorie = generateWeek(createWeekly(4000), seeded(0), avoid);
  const dayIndex = 4;
  assert.ok(highCalorie.days[dayIndex].meals.lunch.calories >= 650);
  const limited = { ...highCalorie, target: 800, days: highCalorie.days.map((day, i) => i !== dayIndex ? day : {
    ...day, meals: { ...day.meals, lunch: { ...day.meals.lunch, locked: true } },
  }) };
  const regenerated = generateWeek(limited, seeded(), avoid);
  assert.match(regenerated.days[dayIndex].error, /无法满足上限/);
  assert.match(regenerated.days[dayIndex].error, /忌口/);
  assert.match(replaceMeal(limited, dayIndex, 'dinner', seeded(), avoid).error, /忌口/);
  const locked = { ...state, days: state.days.map((d, i) => i ? d : { ...d, meals: { ...d.meals, breakfast: { ...d.meals.breakfast, locked: true } } }) };
  const name = locked.days[0].meals.breakfast.ingredients[0];
  assert.match(generateWeek(locked, seeded(), [name]).days[0].error, /锁定餐次含忌口/);
});
test('无忌口保持原随机结果', () => {
  const state = createWeekly(); assert.deepEqual(generateWeek(state, seeded()), generateWeek(state, seeded(), []));
  const a = generateWeek(state, seeded()); assert.deepEqual(replaceMeal(a, 0, 'lunch', seeded()), replaceMeal(a, 0, 'lunch', seeded(), []));
});

test('抽一周遵守忌口，失败时不出签', () => {
  const avoid = ['虾', '鸡蛋', '玉米', '黄瓜'];
  const result = drawWeek(avoid, seeded());
  assert.equal(result.error, '');
  assert.equal(result.days.length, 7);
  for (const day of result.days) {
    assert.ok(!avoid.includes(day.breakfast));
    for (const meal of [day.lunch, day.dinner]) assert.ok(!Object.values(meal).some(item => avoid.includes(item)));
  }
  const failed = drawWeek(vegetable, seeded());
  assert.equal(failed.days, null);
  assert.match(failed.error, /抽不出一周.*蔬菜.*黄瓜/);
  const unrestricted = drawWeek([], seeded());
  assert.equal(unrestricted.days.length, 7);
  for (const day of unrestricted.days) {
    assert.ok(day.breakfast);
    for (const meal of [day.lunch, day.dinner]) {
      for (const field of ['cooking', 'meat', 'vegetable', 'carbohydrate', 'fruit']) assert.ok(meal[field]);
    }
  }
});
