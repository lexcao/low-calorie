import { FOOD_LIBRARY, round1 } from './planner.mjs';
import { normalizeAvoid } from './avoid.mjs';
import { dishConflicts } from './dishes.mjs';

export function resolveGapBudget({ target, totals, weekly }) {
  const dynamic = !!weekly && typeof weekly.todaySuggestion === 'number' && Number.isFinite(weekly.todaySuggestion) && weekly.todaySuggestion !== weekly.todayBase;
  const budget = dynamic ? weekly.todaySuggestion : target.calories;
  const remainingKcal = Math.round(budget - totals.calories);
  const proteinGap = round1(target.protein - totals.protein);
  const note = dynamic ? `按本周动态建议 ${budget} kcal 计算，${remainingKcal <= 0 ? '今日热量已用完' : `余 ${Math.max(0, remainingKcal)} kcal`}` : '';
  return { dynamic, budget, remainingKcal, proteinGap, note };
}

export function recommendGapCloser({ remainingKcal, proteinGap, hasTarget = true, foods = FOOD_LIBRARY, dishes = [], avoid = [], limit = 5 }) {
  const empty = (visible, reason) => ({ visible, canCloseGap: false, maxAchievableProtein: 0, suggestions: [], reason });
  if (!hasTarget || proteinGap <= 0) return empty(false, 'no-gap');
  if (remainingKcal <= 0) return empty(true, 'no-calories');
  const excluded = normalizeAvoid(avoid);
  const sources = [
    ...foods.filter(food => !excluded.some(a => food.name.includes(a))).map(food => ({ food, source: 'library' })),
    ...dishes.filter(dish => !dishConflicts(dish, excluded).length).map(food => ({ food, source: 'dish' })),
  ];
  const variants = sources.map(({ food, source }, index) => [1, 0.5].map(factor => ({
    foodId: food.id, name: food.name, portionLabel: factor === 0.5 ? `0.5 份 · ${food.portion}` : food.portion,
    factor, calories: Math.round(food.calories * factor), protein: round1(food.protein * factor),
    carbs: round1(food.carbs * factor), fat: round1(food.fat * factor), source, portion: food.portion,
    food, key: `${source}:${food.id ?? index}`,
  })).filter(item => item.calories > 0 && item.protein > 0));
  const candidates = [];
  function add(items) {
    const calories = items.reduce((sum, item) => sum + item.calories, 0);
    if (calories > remainingKcal) return;
    const protein = round1(items.reduce((sum, item) => sum + item.protein, 0));
    const label = items.map(item => item.name + (item.factor === 0.5 ? ' 0.5 份' : '')).join(' + ');
    candidates.push({
      id: items.map(item => `${item.key}:${item.factor}`).join('|'),
      setKey: items.map(item => item.key).sort().join('|'),
      items: items.map(({ food, key, ...item }) => item), label, calories, protein,
      carbs: round1(items.reduce((sum, item) => sum + item.carbs, 0)),
      fat: round1(items.reduce((sum, item) => sum + item.fat, 0)), closesGap: protein >= proteinGap,
      entries: items.map(({ food, factor, source }) => ({ name: food.name, portion: food.portion, calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat, servings: factor, source: source === 'dish' ? 'dish' : 'gap' })),
    });
  }
  for (let i = 0; i < variants.length; i++) {
    for (const item of variants[i]) add([item]);
    for (let j = i + 1; j < variants.length; j++) {
      for (const a of variants[i]) for (const b of variants[j]) if (a.key !== b.key) add([a, b]);
    }
  }
  const maxAchievableProtein = round1(Math.max(0, ...candidates.map(c => c.protein)));
  candidates.sort((a, b) => Number(b.closesGap) - Number(a.closesGap) || (a.closesGap
    ? a.items.length - b.items.length || a.calories - b.calories || b.protein / b.calories - a.protein / a.calories
    : b.protein - a.protein || a.calories - b.calories));
  const seen = new Set();
  const suggestions = candidates.filter(c => { if (seen.has(c.setKey)) return false; seen.add(c.setKey); return true; })
    .slice(0, Math.max(0, Math.min(5, Math.floor(Number(limit) || 0))))
    .map(({ setKey, ...candidate }) => candidate);
  const canCloseGap = maxAchievableProtein >= proteinGap;
  return { visible: true, canCloseGap, maxAchievableProtein, suggestions, reason: canCloseGap ? 'ok' : 'insufficient' };
}
