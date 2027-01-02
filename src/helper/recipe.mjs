import { COOKING_OIL_EXTRA, round1 } from './planner.mjs';
import { validateDish } from './dishes.mjs';

export const RECIPE_UNITS = ['份', '克'];
export const OIL_METHODS = Object.keys(COOKING_OIL_EXTRA);
const MACROS = ['calories', 'protein', 'carbs', 'fat'];

// 从份量文字里取克数：150g / (150g) / 150g 熟 / 250ml（按 1 ml ≈ 1 g）。
export function portionMeasure(portion) {
  const text = String(portion ?? '');
  const m = text.match(/(\d+(?:\.\d+)?)\s*(ml|毫升|g|克)(?![a-z])/i);
  if (!m) return null;
  const grams = Number(m[1]);
  if (!Number.isFinite(grams) || grams <= 0) return null;
  const unit = m[2].toLowerCase();
  return { grams, fromMl: unit === 'ml' || unit === '毫升' };
}

export function portionGrams(portion) {
  return portionMeasure(portion)?.grams ?? null;
}

export function canUseGrams(food) {
  return portionGrams(food?.portion) != null;
}

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

function scale(food, factor) {
  const out = {};
  for (const k of MACROS) out[k] = (Number(food?.[k]) || 0) * factor;
  return out;
}

export function ingredientNutrition(food, amount, unit) {
  const measure = portionMeasure(food?.portion);
  const gramsDisabled = !measure;
  const fail = (error, extra = {}) => ({ ok: false, gramsDisabled, error, ...extra });
  if (!food) return fail('请选择食材');
  const n = num(amount);
  if (!Number.isFinite(n) || n <= 0) return fail('用量需为大于 0 的数字');
  const u = String(unit ?? '份').trim();
  if (u === '克' || u === 'g') {
    if (gramsDisabled) return fail(`「${food.name}」的份量（${food.portion || '未标注'}）没有可换算的克数，请按份填写。`, { gramsRejected: true });
    return {
      ok: true, gramsDisabled, factor: n / measure.grams, fromMl: measure.fromMl,
      note: measure.fromMl ? `${food.name}：按 1 ml ≈ 1 g 换算` : '',
      ...scale(food, n / measure.grams),
    };
  }
  if (u === '份') return { ok: true, gramsDisabled, factor: n, fromMl: false, note: '', ...scale(food, n) };
  return fail('单位请选择「份」或「克」');
}

function customNutrition(item) {
  const name = String(item?.name ?? '').trim();
  if (!name) return { ok: false, error: '请填写其他食材的名称' };
  const out = { ok: true, name };
  for (const [k, label] of [['calories', '热量'], ['protein', '蛋白质'], ['carbs', '碳水'], ['fat', '脂肪']]) {
    const raw = item?.[k];
    const n = raw === '' || raw === null || raw === undefined ? 0 : Number(raw);
    if (!Number.isFinite(n) || n < 0) return { ok: false, error: `「${name}」的${label}需为不小于 0 的数字` };
    out[k] = n;
  }
  if (out.calories <= 0 && out.protein <= 0 && out.carbs <= 0 && out.fat <= 0) return { ok: false, error: `请填写「${name}」的营养` };
  return out;
}

export function oilNutrition(oil) {
  if (!oil || oil.mode === 'none' || oil.mode === '' || oil.mode == null) return { ok: true, calories: 0, protein: 0, carbs: 0, fat: 0, label: '' };
  if (oil.mode === 'method') {
    const ref = COOKING_OIL_EXTRA[oil.method];
    if (!ref) return { ok: false, error: '请选择常见烹饪方式' };
    return { ok: true, calories: ref.calories, protein: 0, carbs: 0, fat: ref.fat, label: ref.calories ? `烹饪用油（${oil.method}）` : '' };
  }
  if (oil.mode === 'grams') {
    if (oil.grams === '' || oil.grams == null) return { ok: true, calories: 0, protein: 0, carbs: 0, fat: 0, label: '' };
    const g = Number(oil.grams);
    if (!Number.isFinite(g) || g < 0 || g > 500) return { ok: false, error: '用油克数需为 0–500g 的数字' };
    return { ok: true, calories: g * 9, protein: 0, carbs: 0, fat: g, label: g ? `烹饪用油 ${g}g` : '' };
  }
  return { ok: false, error: '烹饪用油设置无效' };
}

export function parseServings(servings) {
  if (servings === '' || servings === null || servings === undefined) return { ok: false, error: '请填写一共几份' };
  const n = Number(servings);
  if (!Number.isFinite(n)) return { ok: false, error: '份数需为数字' };
  if (n <= 0) return { ok: false, error: '份数需大于 0' };
  if (n < 1) return { ok: false, error: '份数至少为 1' };
  if (Math.abs(n * 2 - Math.round(n * 2)) > 1e-8) return { ok: false, error: '份数请按 0.5 份递增，例如 1、1.5、2' };
  if (n > 100) return { ok: false, error: '份数请不超过 100' };
  return { ok: true, value: n };
}

const rounded = (src, divisor = 1) => Object.fromEntries(MACROS.map(k => [k, round1(src[k] / divisor)]));

export function computeRecipe({ items = [], oil = null, servings = 1 } = {}) {
  const sum = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const notes = [];
  const ingredients = [];
  const lines = [];
  let used = 0;
  for (const item of Array.isArray(items) ? items : []) {
    if (!item) continue;
    if (item.kind === 'custom') {
      if (!String(item.name ?? '').trim() && MACROS.every(k => item[k] === '' || item[k] == null)) continue;
      const c = customNutrition(item);
      if (!c.ok) return { ok: false, error: c.error };
      for (const k of MACROS) sum[k] += c[k];
      ingredients.push(c.name);
      lines.push({ name: c.name, custom: true, ...rounded(c) });
      used++;
      continue;
    }
    if (!item.food && (item.amount === '' || item.amount == null)) continue;
    const r = ingredientNutrition(item.food, item.amount, item.unit);
    if (!r.ok) return { ok: false, error: r.error, gramsRejected: !!r.gramsRejected };
    for (const k of MACROS) sum[k] += r[k];
    if (r.note) notes.push(r.note);
    ingredients.push(item.food.name);
    lines.push({ name: item.food.name, amount: Number(item.amount), unit: item.unit || '份', ...rounded(r) });
    used++;
  }
  const o = oilNutrition(oil);
  if (!o.ok) return { ok: false, error: o.error };
  for (const k of MACROS) sum[k] += o[k];
  if (o.label) { lines.push({ name: o.label, oil: true, ...rounded(o) }); if (o.calories) ingredients.push('食用油'); }
  if (!used) return { ok: false, error: '请至少添加一种食材' };
  const s = parseServings(servings);
  if (!s.ok) return { ok: false, error: s.error };
  return {
    ok: true, error: '', servings: s.value,
    total: rounded(sum), perServing: rounded(sum, s.value),
    notes, ingredients: [...new Set(ingredients)], lines,
  };
}

// 把每份结果整理成菜品库条目（经 validateDish 校验），不改菜品库结构。
export function recipeToDish(result, { name, category } = {}) {
  if (!result?.ok) return { ok: false, error: result?.error || '请先完成计算' };
  return validateDish({
    name, category,
    calories: result.perServing.calories,
    protein: result.perServing.protein,
    carbs: result.perServing.carbs,
    fat: result.perServing.fat,
    ingredients: result.ingredients,
  });
}
