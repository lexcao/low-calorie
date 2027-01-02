import { validateDish } from './dishes.mjs';
import { normalizeAvoid, mealConflicts } from './avoid.mjs';
import { breakfast, carbohydrate, cooking, fruit, meat, vegetable } from './data.mjs';
import { FOOD_LIBRARY, buildDrawnMealFood, clampCalorieTarget, computeTotals, formatDateKey } from './planner.mjs';
import { isDateKey, shiftDateKey } from './dates.mjs';

export const WEEKLY_KEY = 'sancan_weekly_plan_v1';
export const SLOTS = ['breakfast', 'lunch', 'dinner'];
export const PREFERENCES = ['any', 'light', 'protein', 'vegetarian'];
const ingredients = Object.fromEntries(FOOD_LIBRARY.filter(x => x.category === 'sancan').map(x => [x.name, x]));
const breakfastFoods = FOOD_LIBRARY.filter(x => x.category === 'sancan' && x.defaultSlot === 'breakfast');
const oilGrams = { 煮: 0, 烤: 2.8, 煎: 5, 炒: 6.1 };

function breakfastMeal(food) {
  return { ...food, ingredients: [food.name], locked: false };
}
function drawnMeal(method, protein, veg, carb, dessert) {
  const meal = { cooking: method, meat: protein, vegetable: veg, carbohydrate: carb, fruit: dessert };
  return { ...buildDrawnMealFood(meal), ...meal, ingredients: [protein, veg, carb, dessert], locked: false };
}
const mealCandidates = [];
for (const method of cooking) for (const protein of meat) for (const veg of vegetable)
  for (const carb of carbohydrate) for (const dessert of fruit)
    mealCandidates.push(drawnMeal(method, protein, veg, carb, dessert));
const breakfastCandidates = breakfastFoods.map(breakfastMeal);

export function weeklySlotCandidates(slot, preference, avoid = []) {
  const pool = slot === 'breakfast' ? breakfastCandidates : mealCandidates;
  return pool.filter(m => !mealConflicts(m, avoid).length && (preference !== 'light' || slot === 'breakfast' || ['煮', '烤'].includes(m.cooking)) &&
    (preference !== 'vegetarian' || slot === 'breakfast' || m.meat === '鸡蛋'));
}
function score(meal, preference) {
  if (preference === 'light') return -meal.fat;
  if (preference === 'protein') return meal.protein * 100 / Math.max(1, meal.calories);
  return 0;
}
function choose(pool, preference, used, random, exclude) {
  let eligible = pool.filter(x => x.id !== exclude);
  if (!eligible.length) return null;
  const unused = eligible.filter(x => !used.has(x.id));
  if (unused.length) eligible = unused;
  if (preference === 'light' || preference === 'protein') {
    eligible = eligible.slice().sort ( (a, b) => score(b, preference) - score(a, preference));
    eligible = eligible.slice(0, Math.max(1, Math.ceil(eligible.length * 0.25)));
  }
  return { ...eligible[Math.min(eligible.length - 1, Math.floor(Math.max(0, random()) * eligible.length))], locked: false };
}
export function weeklyDayDate(state, index, today = formatDateKey()) {
  return shiftDateKey(isDateKey(state?.startDate) ? state.startDate : today, index);
}
export function createWeekly(target = 1500) {
  return { version: 1, target: clampCalorieTarget(target), preference: 'any', days: Array.from({length: 7}, () => ({ meals: {}, error: '' })), checked: {} };
}
export function generateWeek(state, random = Math.random, avoid = []) {
  avoid = normalizeAvoid(avoid);
  const used = new Set(state.days.flatMap(d => SLOTS.map(s => d.meals[s]).filter(m => m && m.locked).map(m => m.id)));
  const days = state.days.map((day, index) => {
    const meals = {};
    for (const slot of SLOTS) if (day.meals[slot]?.locked) meals[slot] = day.meals[slot];
    const conflicts = SLOTS.filter(s => meals[s] && mealConflicts(meals[s], avoid).length);
    if (conflicts.length) return { meals, error: `第 ${index + 1} 天锁定餐次含忌口：${conflicts.map(s => `${{breakfast: "早餐", lunch: "午餐", dinner: "晚餐"}[s]}（${mealConflicts(meals[s], avoid).join("、")}）`).join("、")}。请解锁后重新生成或换一餐。` };
    const pending = SLOTS.filter(s => !meals[s]);
    const empty = pending.find(s => !weeklySlotCandidates(s, state.preference, avoid).length);
    if (empty && avoid.length) return { meals, error: `第 ${index + 1} 天无法满足：按当前忌口（${avoid.join("、")}）和口味偏好，${{breakfast: "早餐", lunch: "午餐", dinner: "晚餐"}[empty]}没有可选食材或搭配。` };
    const lockedCalories = computeTotals(Object.values(meals)).calories;
    const minima = Object.fromEntries(pending.map(s => [s, Math.min(...weeklySlotCandidates(s, state.preference, avoid).map(m => m.calories))]));
    if (lockedCalories + pending.reduce((sum, s) => sum + minima[s], 0) > state.target) {
      return { meals, error: avoid.length ? `第 ${index + 1} 天无法满足上限：排除忌口（${avoid.join("、")}）后，锁定餐次及其余可选餐次的最低热量超过 ${state.target} kcal。` : `第 ${index + 1} 天无法满足上限：锁定餐次及其余餐次的最低热量超过 ${state.target} kcal。` };
    }
    let remaining = state.target - lockedCalories;
    for (const [i, slot] of pending.entries()) {
      const reserve = pending.slice(i + 1).reduce((sum, s) => sum + minima[s], 0);
      const choice = choose(weeklySlotCandidates(slot, state.preference, avoid).filter(m => m.calories <= remaining - reserve), state.preference, used, random);
      if (!choice) return { meals, error: `第 ${index + 1} 天无法满足上限：没有符合偏好和剩余热量的餐次。` };
      meals[slot] = choice; remaining -= choice.calories; used.add(choice.id);
    }
    return { meals, error: '' };
  });
  return { ...state, days };
}
export function replaceMeal(state, dayIndex, slot, random = Math.random, avoid = []) {
  avoid = normalizeAvoid(avoid);
  const day = state.days[dayIndex];
  if (!day || !SLOTS.includes(slot)) return { state, error: '餐次不存在。' };
  if (day.meals[slot]?.locked) return { state, error: '请先解锁这一餐。' };
  const other = SLOTS.filter(s => s !== slot).map(s => day.meals[s]).filter(Boolean);
  const missing = SLOTS.filter(s => s !== slot && !day.meals[s]);
  const empty = [...missing, slot].find(s => !weeklySlotCandidates(s, state.preference, avoid).length);
  if (empty && avoid.length) return { state, error: `第 ${dayIndex + 1} 天无法换餐：按当前忌口（${avoid.join("、")}）和口味偏好，${{breakfast: "早餐", lunch: "午餐", dinner: "晚餐"}[empty]}没有可选食材或搭配。` };
  const reserve = missing.reduce((sum, s) => sum + Math.min(...weeklySlotCandidates(s, state.preference, avoid).map(m => m.calories)), 0);
  const budget = state.target - computeTotals(other).calories - reserve;
  const used = new Set(state.days.flatMap(d => SLOTS.map(s => d.meals[s]).filter(Boolean).map(m => m.id)));
  const choice = choose(weeklySlotCandidates(slot, state.preference, avoid).filter(m => m.calories <= budget), state.preference, used, random, day.meals[slot]?.id);
  if (!choice) return { state, error: avoid.length ? `第 ${dayIndex + 1} 天无法换餐：排除忌口（${avoid.join("、")}）后，没有符合口味偏好、剩余热量且不同于当前餐次的替换餐次。` : `第 ${dayIndex + 1} 天无法满足上限：没有符合偏好和剩余热量的替换餐次。` };
  const meals = { ...day.meals, [slot]: choice };
  const days = state.days.map((d, i) => i === dayIndex ? { meals, error: SLOTS.every(s => meals[s]) ? '' : d.error } : d);
  return { state: { ...state, days }, error: '' };
}
export function toggleLock(state, dayIndex, slot) {
  const days = state.days.map((d, i) => i !== dayIndex || !d.meals[slot] ? d : { ...d, meals: { ...d.meals, [slot]: { ...d.meals[slot], locked: !d.meals[slot].locked } } });
  return { ...state, days };
}
export function toggleChecked(state, name) { return { ...state, checked: { ...state.checked, [name]: !state.checked[name] } }; }
export function shoppingList(state) {
  const items = new Map();
  function add(name, category, portion) {
    const item = items.get(name) || { name, category, portion, count: 0 };
    item.count++; items.set(name, item);
  }
  for (const day of state.days) for (const slot of SLOTS) {
    const meal = day.meals[slot]; if (!meal) continue;
    for (const name of meal.ingredients) {
      const category = name === '鸡蛋' || meat.includes(name) ? '肉蛋' : vegetable.includes(name) ? '蔬菜' : fruit.includes(name) ? '水果' : carbohydrate.includes(name) || breakfast.includes(name) ? '主食' : meal.source === 'dish' ? '其它' : '调味';
      add(name, category, ingredients[name]?.portion || '1份');
    }
    if (oilGrams[meal.cooking]) add('烹饪油', '调味', `${oilGrams[meal.cooking]}g`);
  }
  // Oil portions differ by cooking method, so sum their actual standard amounts.
  let oil = 0;
  for (const day of state.days) for (const slot of SLOTS) oil += oilGrams[day.meals[slot]?.cooking] || 0;
  return [...items.values()].map(item => {
    const match = item.portion.match(/(\d+(?:\.\d+)?)\s*g\b/i);
    const grams = item.name === '烹饪油' ? oil : match ? Number(match[1]) * item.count : null;
    return { ...item, grams: grams === null ? null : Math.round(grams * 10) / 10, checked: !!state.checked[item.name] };
  });
}
export function serializeWeekly(state) { return JSON.stringify(state); }
export function deserializeWeekly(raw, fallback = 1500) {
  try {
    const data = JSON.parse(raw);
    if (!data || data.version !== 1 || !Array.isArray(data.days) || data.days.length !== 7 || !PREFERENCES.includes(data.preference) || !data.checked || typeof data.checked !== 'object') throw Error();
    const days = data.days.map(day => {
      if (!day || !day.meals || typeof day.meals !== 'object') throw Error();
      const meals = {};
      for (const slot of SLOTS) {
        const saved = day.meals[slot]; if (!saved) continue;
        const original = (slot === 'breakfast' ? breakfastCandidates : mealCandidates).find(m => m.id === saved.id);
        if (!original && saved.source === 'dish') { const result = validateDish(saved); if (!result.ok || typeof saved.id !== 'string' || !saved.id) throw Error(); meals[slot] = { ...result.item, locked: saved.locked === true }; }
        else { if (!original) throw Error(); meals[slot] = { ...original, locked: saved.locked === true }; }
      }
      return { meals, error: typeof day.error === 'string' ? day.error.slice(0, 200) : '' };
    });
    return { version: 1, ...(isDateKey(data.startDate) ? { startDate: data.startDate } : {}), target: clampCalorieTarget(data.target), preference: data.preference, days, checked: Object.fromEntries(Object.entries(data.checked).filter(([,v]) => v === true)) };
  } catch { return createWeekly(fallback); }
}
