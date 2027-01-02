import test from 'node:test';
import assert from 'node:assert/strict';
import { portionGrams, portionMeasure, ingredientNutrition, computeRecipe, recipeToDish, parseServings, oilNutrition, canUseGrams } from '../src/helper/recipe.mjs';
import { FOOD_LIBRARY, COOKING_OIL_EXTRA, round1 } from '../src/helper/planner.mjs';
import { validateDish, upsertDish, loadDishes, saveDishes, dishConflicts, DISH_KEY } from '../src/helper/dishes.mjs';
import { recommendGapCloser } from '../src/helper/gapCloser.mjs';
import { addDishToLog } from '../src/helper/log.mjs';

const food = (name) => FOOD_LIBRARY.find(f => f.name === name);
const memory = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; };

test('portionGrams 解析 g 与 ml', () => {
  assert.equal(portionGrams('150g'), 150);
  assert.equal(portionGrams('1根 (150g)'), 150);
  assert.equal(portionGrams('150g 熟'), 150);
  assert.equal(portionGrams('1片全麦 (40g)'), 40);
  assert.equal(portionGrams('1碗 (250ml)'), 250);
  assert.equal(portionMeasure('1杯 (350ml)').fromMl, true);
  assert.equal(portionMeasure('150g').fromMl, false);
  assert.equal(portionGrams('1份 (少油醋汁)'), null);
  assert.equal(portionGrams('1份'), null);
  assert.equal(portionGrams('1碗 (少油)'), null);
  assert.equal(portionGrams(''), null);
  assert.equal(portionGrams(undefined), null);
});

test('按份换算按份数倍率', () => {
  const r = ingredientNutrition(food('鸡胸肉'), 1.5, '份');
  assert.equal(r.ok, true);
  assert.equal(r.calories, 198 * 1.5);
  assert.equal(r.protein, 36.8 * 1.5);
});

test('按克换算按 amount / portionGrams', () => {
  const r = ingredientNutrition(food('鸡胸肉'), 300, '克');
  assert.equal(r.ok, true);
  assert.equal(r.calories, 396);
  assert.ok(Math.abs(r.protein - 73.6) < 1e-9);
  const half = ingredientNutrition(food('鸡蛋'), 25, '克');
  assert.equal(half.calories, 36);
});

test('ml 份量按 1 ml ≈ 1 g 换算并标注', () => {
  const r = ingredientNutrition(food('紫菜蛋花汤'), 125, '克');
  assert.equal(r.ok, true);
  assert.equal(r.fromMl, true);
  assert.equal(r.calories, 32);
  assert.match(r.note, /1 ml ≈ 1 g/);
});

test('克数解析失败时不按克乱算，提示按份', () => {
  const f = food('荞麦面鸡肉便当');
  assert.equal(canUseGrams(f), false);
  const r = ingredientNutrition(f, 100, '克');
  assert.equal(r.ok, false);
  assert.equal(r.gramsDisabled, true);
  assert.match(r.error, /按份填写/);
  assert.equal(r.calories, undefined);
  const byServing = ingredientNutrition(f, 1, '份');
  assert.equal(byServing.ok, true);
  assert.equal(byServing.calories, 430);
  const recipe = computeRecipe({ items: [{ food: f, amount: 100, unit: '克' }], servings: 1 });
  assert.equal(recipe.ok, false);
  assert.equal(recipe.gramsRejected, true);
});

test('用量非法时拒绝', () => {
  assert.equal(ingredientNutrition(food('鸡胸肉'), 0, '份').ok, false);
  assert.equal(ingredientNutrition(food('鸡胸肉'), -2, '克').ok, false);
  assert.equal(ingredientNutrition(food('鸡胸肉'), 'abc', '份').ok, false);
  assert.equal(ingredientNutrition(food('鸡胸肉'), 1, '勺').ok, false);
});

test('烹饪用油计入：常见方式与手填克数', () => {
  const base = computeRecipe({ items: [{ food: food('鸡胸肉'), amount: 1, unit: '份' }], servings: 1 });
  const fried = computeRecipe({ items: [{ food: food('鸡胸肉'), amount: 1, unit: '份' }], oil: { mode: 'method', method: '炒' }, servings: 1 });
  assert.equal(fried.total.calories, round1(base.total.calories + COOKING_OIL_EXTRA['炒'].calories));
  assert.equal(fried.total.fat, round1(base.total.fat + COOKING_OIL_EXTRA['炒'].fat));
  const boiled = computeRecipe({ items: [{ food: food('鸡胸肉'), amount: 1, unit: '份' }], oil: { mode: 'method', method: '煮' }, servings: 1 });
  assert.equal(boiled.total.calories, base.total.calories);
  const grams = computeRecipe({ items: [{ food: food('鸡胸肉'), amount: 1, unit: '份' }], oil: { mode: 'grams', grams: 10 }, servings: 1 });
  assert.equal(grams.total.calories, base.total.calories + 90);
  assert.equal(grams.total.fat, round1(base.total.fat + 10));
  assert.equal(oilNutrition({ mode: 'grams', grams: -1 }).ok, false);
  assert.equal(oilNutrition({ mode: 'method', method: '炸' }).ok, false);
});

test('份数 ≤ 0 或非法拒绝，0.5 步进允许', () => {
  for (const s of [0, -1, -0.5, 'abc', '', null, 1.3, 2.25]) assert.equal(parseServings(s).ok, false, String(s));
  assert.equal(parseServings(0.5).ok, false);
  for (const s of [1, 1.5, 2, '3', 4.5]) assert.equal(parseServings(s).ok, true, String(s));
  const items = [{ food: food('鸡胸肉'), amount: 2, unit: '份' }];
  assert.equal(computeRecipe({ items, servings: 0 }).ok, false);
  assert.equal(computeRecipe({ items, servings: -3 }).ok, false);
  const half = computeRecipe({ items, servings: 1.5 });
  assert.equal(half.ok, true);
  assert.equal(half.perServing.calories, round1(396 / 1.5));
});

test('四舍五入口径与 round1 一致，每份 = 整锅 / 份数', () => {
  const r = computeRecipe({
    items: [
      { food: food('鸡胸肉'), amount: 300, unit: '克' },
      { food: food('花椰菜'), amount: 1.5, unit: '份' },
      { food: food('紫菜蛋花汤'), amount: 200, unit: '克' },
      { kind: 'custom', name: '生抽', calories: 20, protein: 2, carbs: 3, fat: 0 },
    ],
    oil: { mode: 'method', method: '炒' },
    servings: 3,
  });
  assert.equal(r.ok, true);
  const raw = {
    calories: 396 + 60 + 64 * 0.8 + 20 + 55,
    protein: 73.6 + 3.1 * 1.5 + 4.8 * 0.8 + 2,
    carbs: 0 + 7.5 * 1.5 + 3.2 * 0.8 + 3,
    fat: 8.4 + 0.4 * 1.5 + 3.4 * 0.8 + 6.1,
  };
  for (const k of Object.keys(raw)) {
    assert.equal(r.total[k], round1(raw[k]));
    assert.equal(r.perServing[k], round1(raw[k] / 3));
  }
  assert.deepEqual(r.notes, ['紫菜蛋花汤：按 1 ml ≈ 1 g 换算']);
});

test('没有食材时不计算', () => {
  assert.equal(computeRecipe({ items: [{ food: null, amount: '', unit: '份' }], servings: 2 }).ok, false);
  assert.equal(computeRecipe({ items: [], servings: 2 }).ok, false);
});

test('保存结果通过 validateDish，食材名写入 ingredients', () => {
  const r = computeRecipe({ items: [{ food: food('鸡胸肉'), amount: 300, unit: '克' }, { food: food('花椰菜'), amount: 1, unit: '份' }, { kind: 'custom', name: '生抽', calories: 20, protein: 2, carbs: 3, fat: 0 }], oil: { mode: 'grams', grams: 8 }, servings: 2 });
  const dish = recipeToDish(r, { name: '西兰花炒鸡胸', category: '家常菜' });
  assert.equal(dish.ok, true);
  assert.equal(validateDish(dish.item).ok, true);
  assert.equal(dish.item.calories, Math.round(r.perServing.calories));
  assert.equal(dish.item.protein, r.perServing.protein);
  assert.deepEqual(dish.item.ingredients, ['鸡胸肉', '花椰菜', '生抽', '食用油']);
  assert.equal(dish.item.portion, '1份');
  assert.equal(recipeToDish(r, { name: '', category: '家常菜' }).ok, false);
  assert.equal(recipeToDish({ ok: false, error: 'x' }, { name: 'a' }).ok, false);

  const storage = memory();
  const saved = upsertDish(loadDishes(storage), dish.item);
  assert.equal(saveDishes(storage, saved.dishes), true);
  assert.equal(DISH_KEY, 'sancan_dish_library_v1');
  const loaded = loadDishes(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, '西兰花炒鸡胸');
});

test('保存后的菜品受忌口过滤，可打卡并被补蛋白救场引用', () => {
  const r = computeRecipe({ items: [{ food: food('鸡胸肉'), amount: 300, unit: '克' }], servings: 2 });
  const dish = recipeToDish(r, { name: '水煮鸡胸', category: '家常菜' }).item;
  assert.deepEqual(dishConflicts(dish, ['鸡胸肉']), ['鸡胸肉']);
  assert.deepEqual(dishConflicts(dish, ['虾']), []);

  const blocked = addDishToLog({}, '2027-01-02', dish, 'lunch', ['鸡胸肉']);
  assert.equal(blocked.ok, false);
  const logged = addDishToLog({}, '2027-01-02', dish, 'lunch', []);
  assert.equal(logged.ok, true);

  const gap = recommendGapCloser({ remainingKcal: 800, proteinGap: 20, foods: [], dishes: [dish], avoid: [] });
  assert.ok(gap.suggestions.some(s => s.items.some(i => i.name === '水煮鸡胸')));
  const avoided = recommendGapCloser({ remainingKcal: 800, proteinGap: 20, foods: [], dishes: [dish], avoid: ['鸡胸肉'] });
  assert.ok(!avoided.suggestions.some(s => s.items.some(i => i.name === '水煮鸡胸')));
});
