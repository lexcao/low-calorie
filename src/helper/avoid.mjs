import { breakfast, meat, vegetable, carbohydrate, fruit, cooking } from './data.mjs';

export const AVOID_KEY = 'sancan_avoid_ingredients_v1';
export const AVOID_GROUPS = [
  { label: '早餐', items: breakfast.filter(x => x !== '鸡蛋' && x !== '玉米') },
  { label: '肉蛋', items: meat },
  { label: '蔬菜', items: vegetable },
  { label: '主食', items: carbohydrate },
  { label: '水果', items: fruit },
];
const known = new Set(AVOID_GROUPS.flatMap(group => group.items));
export function normalizeAvoid(value) { return Array.isArray(value) ? [...new Set(value.filter(x => typeof x === 'string' && known.has(x)))] : []; }
export function loadAvoid(storage) { try { return normalizeAvoid(JSON.parse(storage.getItem(AVOID_KEY))); } catch { return []; } }
export function saveAvoid(storage, value) { try { storage.setItem(AVOID_KEY, JSON.stringify(normalizeAvoid(value))); return true; } catch { return false; } }
export function filterAvoid(items, avoid) { const excluded = new Set(normalizeAvoid(avoid)); return items.filter(x => !excluded.has(x)); }
export function mealConflicts(meal, avoid) { return normalizeAvoid(avoid).filter(x => (meal?.ingredients || []).some(i => meal?.source === 'dish' ? i.includes(x) : i === x)); }
export function drawError(avoid, includeBreakfast = false, period = includeBreakfast ? '一天' : '一餐') {
  const groups = [...(includeBreakfast ? [['早餐', breakfast]] : []), ['肉', meat], ['蔬菜', vegetable], ['主食', carbohydrate], ['水果', fruit]];
  const empty = groups.filter(([, items]) => !filterAvoid(items, avoid).length);
  return empty.length ? `按当前忌口抽不出${period}：${empty.map(([name, items]) => `${name}类食材已全部忌口（${items.join('、')}）`).join('；')}。请取消部分忌口后重试。` : '';
}
const pick = (items, random) => items[Math.floor(random() * items.length)];
export function drawMeal(avoid = [], random = Math.random) {
  const error = drawError(avoid); if (error) return { meal: null, error };
  return { meal: { cooking: pick(cooking, random), meat: pick(filterAvoid(meat, avoid), random), vegetable: pick(filterAvoid(vegetable, avoid), random), carbohydrate: pick(filterAvoid(carbohydrate, avoid), random), fruit: pick(filterAvoid(fruit, avoid), random) }, error: '' };
}
export function drawDay(avoid = [], random = Math.random) {
  const error = drawError(avoid, true); if (error) return { day: null, error };
  const time = new Date();
  return { day: { time, seed: time.getTime(), breakfast: pick(filterAvoid(breakfast, avoid), random), lunch: drawMeal(avoid, random).meal, dinner: drawMeal(avoid, random).meal }, error: '' };
}

export function drawWeek(avoid = [], random = Math.random) {
  const error = drawError(avoid, true, '一周');
  if (error) return { days: null, error };
  return { days: Array.from({ length: 7 }, () => drawDay(avoid, random).day), error: '' };
}
