import test from "node:test";
import assert from "node:assert/strict";
import {
  FOOD_LIBRARY,
  DEFAULT_CALORIE_TARGET,
  createEmptyPlan,
  addEntryToPlan,
  updateEntryServings,
  removeEntryFromPlan,
  clearPlanEntries,
  setCalorieTarget,
  computeTotals,
  computeBudgetStatus,
  getMacroTargets,
  validateCustomFood,
  buildDrawnMealFood,
  buildDrawnBreakfastFood,
  serializePlan,
  deserializePlan,
  loadPlanFromStorage,
  savePlanToStorage,
  generateDailySummary,
} from "../src/helper/planner.mjs";
import { breakfast, meat, vegetable, carbohydrate, fruit } from "../src/helper/data.mjs";

test("FOOD_LIBRARY covers all real ingredients from data.mjs", () => {
  const names = new Set(FOOD_LIBRARY.map((f) => f.name));
  for (const item of [...breakfast, ...meat, ...vegetable, ...carbohydrate, ...fruit]) {
    assert.ok(names.has(item), `missing data.mjs ingredient: ${item}`);
  }
});

test("macro targets and budget status calculate remaining and over-budget accurately", () => {
  const targets = getMacroTargets(1500);
  assert.equal(targets.calories, 1500);
  assert.equal(targets.protein, 113);
  assert.equal(targets.carbs, 169);
  assert.equal(targets.fat, 42);

  const entries = [
    { id: "1", slot: "breakfast", name: "鸡蛋", portion: "1个", calories: 72, protein: 6.3, carbs: 0.6, fat: 4.8, servings: 2 },
    { id: "2", slot: "lunch", name: "鸡胸肉", portion: "150g", calories: 198, protein: 36.8, carbs: 0, fat: 4.2, servings: 1 },
  ];
  const under = computeBudgetStatus(entries, 1500);
  assert.equal(under.calories.consumed, 342);
  assert.equal(under.calories.remaining, 1158);
  assert.equal(under.calories.isOver, false);
  assert.equal(under.protein.consumed, 49.4);

  const over = computeBudgetStatus(
    [{ id: "3", slot: "dinner", name: "大餐", portion: "1份", calories: 1750, protein: 120, carbs: 180, fat: 60, servings: 1 }],
    1500
  );
  assert.equal(over.calories.isOver, true);
  assert.equal(over.calories.overBy, 250);
  assert.equal(over.calories.remaining, 0);
  assert.equal(over.calories.barPercent, 100);
  assert.ok(over.calories.rawPercent > 100);
});

test("add, merge servings, update servings, remove, and clear plan entries", () => {
  let plan = createEmptyPlan("2026-12-22", DEFAULT_CALORIE_TARGET);
  const egg = FOOD_LIBRARY.find((f) => f.name === "鸡蛋");
  plan = addEntryToPlan(plan, egg, "breakfast", () => "e1");
  assert.equal(plan.entries.length, 1);
  assert.equal(plan.entries[0].servings, 1);

  // Adding same item in same slot increments servings
  plan = addEntryToPlan(plan, egg, "breakfast", () => "e2");
  assert.equal(plan.entries.length, 1);
  assert.equal(plan.entries[0].servings, 2);

  // Decrement by 0.5
  plan = updateEntryServings(plan, "e1", -0.5);
  assert.equal(plan.entries[0].servings, 1.5);

  // Decrement to 0 removes item
  plan = updateEntryServings(plan, "e1", -1.5);
  assert.equal(plan.entries.length, 0);

  // Remove & clear
  plan = addEntryToPlan(plan, egg, "lunch", () => "e3");
  plan = removeEntryFromPlan(plan, "e3");
  assert.equal(plan.entries.length, 0);

  plan = addEntryToPlan(plan, egg, "dinner", () => "e4");
  plan = clearPlanEntries(plan);
  assert.equal(plan.entries.length, 0);
});

test("validateCustomFood handles valid and invalid inputs", () => {
  assert.equal(validateCustomFood({ name: "  ", calories: 200 }).ok, false);
  assert.equal(validateCustomFood({ name: "拿铁", calories: 0 }).ok, false);
  assert.equal(validateCustomFood({ name: "拿铁", calories: 150, protein: -5 }).ok, false);

  const valid = validateCustomFood({
    name: "燕麦拿铁",
    slot: "snack",
    calories: "165",
    protein: "4.5",
    carbs: "22",
    fat: "",
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.item.name, "燕麦拿铁");
  assert.equal(valid.item.slot, "snack");
  assert.equal(valid.item.calories, 165);
  assert.equal(valid.item.protein, 4.5);
  assert.equal(valid.item.carbs, 22);
  assert.equal(valid.item.fat, 0);
});

test("buildDrawnMealFood and buildDrawnBreakfastFood produce valid nutrition", () => {
  const mealFood = buildDrawnMealFood({
    cooking: "煮",
    meat: "鸡胸肉",
    vegetable: "花椰菜",
    carbohydrate: "红薯",
    fruit: "圣女果",
  });
  assert.equal(mealFood.calories, 198 + 40 + 135 + 22);
  assert.ok(mealFood.protein > 40);

  const bfFood = buildDrawnBreakfastFood("燕麦");
  assert.equal(bfFood.calories, 150);
});

test("localStorage serialization, deserialization, and corrupt data fallback", () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };

  let plan = createEmptyPlan("2026-12-22", 1800);
  plan = setCalorieTarget(plan, 1800);
  plan = addEntryToPlan(plan, FOOD_LIBRARY[0], "breakfast", () => "id-1");

  assert.equal(savePlanToStorage(mockStorage, plan), true);
  const loaded = loadPlanFromStorage(mockStorage, "2026-12-22");
  assert.equal(loaded.calorieTarget, 1800);
  assert.equal(loaded.entries.length, 1);
  assert.equal(loaded.entries[0].name, FOOD_LIBRARY[0].name);

  // Corrupt JSON falls back cleanly
  const fallback = deserializePlan("{broken json", "2026-12-22", 1600);
  assert.equal(fallback.calorieTarget, 1600);
  assert.deepEqual(fallback.entries, []);

  // Round-trip serializePlan
  const roundTripped = deserializePlan(serializePlan(plan), "2026-12-22");
  assert.equal(roundTripped.entries.length, 1);
});

test("generateDailySummary formats meals, totals, and remaining budget cleanly", () => {
  let plan = createEmptyPlan("2026-12-22", 1500);
  const chicken = FOOD_LIBRARY.find((f) => f.name === "鸡胸肉");
  const egg = FOOD_LIBRARY.find((f) => f.name === "鸡蛋");
  plan = addEntryToPlan(plan, egg, "breakfast", () => "a1");
  plan = addEntryToPlan(plan, chicken, "lunch", () => "a2");

  const summary = generateDailySummary(plan, "2026年12月22日");
  assert.ok(summary.includes("三餐签 · 今日搭配小结"));
  assert.ok(summary.includes("270 / 1500 kcal"));
  assert.ok(summary.includes("剩余 1230 kcal"));
  assert.ok(summary.includes("鸡蛋"));
  assert.ok(summary.includes("鸡胸肉"));
  assert.ok(summary.includes("晚餐：暂未安排"));
  assert.equal(computeTotals(plan.entries).calories, 270);
});
