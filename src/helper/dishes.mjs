import { validateCustomFood } from './planner.mjs';
import { normalizeAvoid } from './avoid.mjs';
export const DISH_KEY = 'sancan_dish_library_v1';
export const DISH_CATEGORIES = ['早餐', '家常菜', '常见外食', '加餐'];
export function validateDish(input) {
  const result = validateCustomFood(input);
  if (!result.ok) return result;
  if (Number(input.calories) < 1) return { ok: false, error: '热量需为 1–5000 kcal' };
  const ingredients = Array.isArray(input.ingredients) ? input.ingredients : String(input.ingredients || '').split(/[、,，]/);
  return { ok: true, item: { ...result.item, id: typeof input.id === 'string' && input.id ? input.id : `dish-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, category: DISH_CATEGORIES.includes(input.category) ? input.category : '家常菜', ingredients: [...new Set(ingredients.filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean))], source: 'dish', portion: '1份' } };
}
export function loadDishes(storage) { try { const data = JSON.parse(storage.getItem(DISH_KEY)); if (!Array.isArray(data)) return []; const results = data.map(validateDish); return results.every(x => x.ok) ? results.map(x => x.item) : []; } catch { return []; } }
export function saveDishes(storage, dishes) { try { storage.setItem(DISH_KEY, JSON.stringify(dishes)); return true; } catch { return false; } }
export function upsertDish(dishes, input) { const result = validateDish(input); if (!result.ok) return result; return { ...result, dishes: [...dishes.filter(x => x.id !== result.item.id), result.item] }; }
export function deleteDish(dishes, id) { return dishes.filter(x => x.id !== id); }
export function dishConflicts(dish, avoid) { return normalizeAvoid(avoid).filter(a => (dish?.ingredients || []).some(x => x.includes(a))); }
export function availableDishes(dishes, avoid) { return dishes.filter(d => !dishConflicts(d, avoid).length); }
export function drawDish(dishes, avoid, random = Math.random) { const pool = availableDishes(dishes, avoid); if (!dishes.length) return { dish: null, error: '菜品库还是空的，请先到菜品库添加。' }; if (!pool.length) return { dish: null, error: `菜品库里的 ${dishes.length} 道菜都含当前忌口（${normalizeAvoid(avoid).join('、')}），没有可抽的菜。可到菜品库修改主要食材或取消部分忌口。` }; return { dish: pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))], error: '' }; }
export function dishAsMeal(dish) { return { ...dish, source: 'dish', locked: false }; }
