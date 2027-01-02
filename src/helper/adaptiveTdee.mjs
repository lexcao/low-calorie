import { isDateKey, shiftDateKey } from './dates.mjs';
import { formatDateKey, MIN_CALORIE_TARGET, MAX_CALORIE_TARGET, STORAGE_KEY_PREFIX, TARGET_STORAGE_KEY, loadPlanFromStorage, savePlanToStorage, setCalorieTarget } from './planner.mjs';
import { dayEntries, summarizeEntries, getDayWeight, resolveTarget } from './log.mjs';
import { DEFICITS, safetyFloorKcal, syncTargets, SYNC_KEY } from './targets.mjs';
import { WEEKLY_KEY, deserializeWeekly, serializeWeekly } from './weekly.mjs';

export const EXCLUDED_KEY = 'sancan_tdee_excluded_v1';
export const UNDO_KEY = 'sancan_tdee_undo_v1';
export const KCAL_PER_KG = 7700;
export const WINDOW_OPTIONS = [21, 28];
export const MIN_SPAN_DAYS = 14;
export const MIN_FOOD_DAYS = 10;
export const MIN_WEIGHT_RECORDS = 8;
export const MIN_WEIGHT_SPAN_DAYS = 10;
export const ABNORMAL_LOW = 900;
export const ABNORMAL_HIGH = 4500;
export const EXTREME_SLOPE = 0.3; // kg/天，约每周 2.1 kg，超出正常脂肪变化范围
export const DISCLAIMER = '近似估算，仅供参考，不替代医疗建议。';

const DAY_MS = 86400000;
function dayNumber(key) { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY_MS); }
function diffDays(a, b) { return dayNumber(b) - dayNumber(a); }
const shortDate = (k) => Number(k.slice(5, 7)) + '/' + Number(k.slice(8));

/** 截至昨天的最近 n 天（不含今天），升序。 */
export function calibrationWindow(todayKey = formatDateKey(), windowDays = 21) {
  const n = WINDOW_OPTIONS.includes(Number(windowDays)) ? Number(windowDays) : 21;
  const end = shiftDateKey(todayKey, -1);
  return Array.from({ length: n }, (_, i) => shiftDateKey(end, i - (n - 1)));
}

/** 最小二乘线性回归：points 为 [{ x, y }]，返回斜率；点数不足或 x 全相同返回 null。 */
export function linearSlope(points) {
  const pts = (points || []).filter(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (pts.length < 2) return null;
  const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length, my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  let sxx = 0, sxy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); }
  return sxx === 0 ? null : sxy / sxx;
}

export function loadExcludedDates(storage) {
  try {
    const raw = storage?.getItem(EXCLUDED_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? [...new Set(list.filter(isDateKey))].sort() : [];
  } catch { return []; }
}

export function saveExcludedDates(storage, dates) {
  try { storage.setItem(EXCLUDED_KEY, JSON.stringify([...new Set((dates || []).filter(isDateKey))].sort())); return true; } catch { return false; }
}

export function toggleExcludedDate(dates, dateKey) {
  const set = new Set((dates || []).filter(isDateKey));
  if (set.has(dateKey)) set.delete(dateKey); else if (isDateKey(dateKey)) set.add(dateKey);
  return [...set].sort();
}

/**
 * 根据饮食与体重记录反推维持热量。
 * options: { todayKey, windowDays, excluded, profile }
 */
export function estimateMaintenance(log, options = {}) {
  const todayKey = isDateKey(options.todayKey) ? options.todayKey : formatDateKey();
  const windowDays = WINDOW_OPTIONS.includes(Number(options.windowDays)) ? Number(options.windowDays) : 21;
  const dates = calibrationWindow(todayKey, windowDays);
  const excludedSet = new Set((options.excluded || []).filter(isDateKey));
  const start = dates[0], end = dates[dates.length - 1];

  const foodDays = [], excludedDays = [], weights = [];
  for (const dateKey of dates) {
    const entries = dayEntries(log, dateKey);
    if (entries.length) {
      const item = { dateKey, kcal: summarizeEntries(entries).calories, excluded: excludedSet.has(dateKey) };
      (item.excluded ? excludedDays : foodDays).push(item);
    }
    const w = getDayWeight(log, dateKey);
    if (w !== null) weights.push({ dateKey, weight: w, x: diffDays(start, dateKey) });
  }
  const todayEntries = dayEntries(log, todayKey);
  const todayExcluded = todayEntries.length > 0 || getDayWeight(log, todayKey) !== null;

  const recordDates = [...foodDays.map(d => d.dateKey), ...excludedDays.map(d => d.dateKey), ...weights.map(w => w.dateKey)].sort();
  const spanDays = recordDates.length >= 2 ? diffDays(recordDates[0], recordDates[recordDates.length - 1]) : 0;
  const weightSpanDays = weights.length >= 2 ? diffDays(weights[0].dateKey, weights[weights.length - 1].dateKey) : 0;

  const missing = [];
  if (spanDays < MIN_SPAN_DAYS) missing.push({ key: 'span', need: MIN_SPAN_DAYS - spanDays, text: '记录跨度还差 ' + (MIN_SPAN_DAYS - spanDays) + ' 天（需至少 ' + MIN_SPAN_DAYS + ' 天）' });
  if (foodDays.length < MIN_FOOD_DAYS) missing.push({ key: 'food', need: MIN_FOOD_DAYS - foodDays.length, text: '还差 ' + (MIN_FOOD_DAYS - foodDays.length) + ' 个饮食记录日（需至少 ' + MIN_FOOD_DAYS + ' 天）' });
  if (weights.length < MIN_WEIGHT_RECORDS) missing.push({ key: 'weight', need: MIN_WEIGHT_RECORDS - weights.length, text: '还差 ' + (MIN_WEIGHT_RECORDS - weights.length) + ' 次体重记录（需至少 ' + MIN_WEIGHT_RECORDS + ' 次）' });
  if (weightSpanDays < MIN_WEIGHT_SPAN_DAYS) missing.push({ key: 'weightSpan', need: MIN_WEIGHT_SPAN_DAYS - weightSpanDays, text: '首尾体重记录跨度还差 ' + (MIN_WEIGHT_SPAN_DAYS - weightSpanDays) + ' 天（需至少 ' + MIN_WEIGHT_SPAN_DAYS + ' 天）' });

  const base = {
    todayKey, windowDays, start, end,
    rangeText: shortDate(start) + ' – ' + shortDate(end),
    foodDays, excludedDays, weights, todayExcluded,
    spanDays, weightSpanDays,
    counts: { foodDays: foodDays.length, excludedDays: excludedDays.length, weights: weights.length },
    sufficient: missing.length === 0,
    missing,
    avgLoggedKcal: null, slopeKgPerDay: null, maintenanceKcal: null,
    abnormal: false, abnormalReason: '',
    suggestion: null,
  };
  if (!base.sufficient) return base;

  const avg = foodDays.reduce((s, d) => s + d.kcal, 0) / foodDays.length;
  const slope = linearSlope(weights.map(w => ({ x: w.x, y: w.weight })));
  if (slope === null) {
    base.sufficient = false;
    base.missing = [{ key: 'weightSpan', need: 1, text: '体重记录日期过于集中，无法估算变化趋势' }];
    return base;
  }
  const maintenance = Math.round(avg - slope * KCAL_PER_KG);
  base.avgLoggedKcal = Math.round(avg);
  base.slopeKgPerDay = slope;
  base.maintenanceKcal = maintenance;
  if (Math.abs(slope) > EXTREME_SLOPE) { base.abnormal = true; base.abnormalReason = '体重变化速度异常'; }
  else if (maintenance < ABNORMAL_LOW) { base.abnormal = true; base.abnormalReason = '估算维持热量低于 ' + ABNORMAL_LOW + ' kcal'; }
  else if (maintenance > ABNORMAL_HIGH) { base.abnormal = true; base.abnormalReason = '估算维持热量高于 ' + ABNORMAL_HIGH + ' kcal'; }
  base.suggestion = suggestTarget(maintenance, options.profile, { abnormal: base.abnormal, abnormalReason: base.abnormalReason });
  return base;
}

/** 沿用当前减脂档位，给出建议目标；受安全下限与 [800, 4000] 约束。 */
export function suggestTarget(maintenanceKcal, profile, flags = {}) {
  const speed = profile?.speed in DEFICITS ? profile.speed : 'standard';
  const deficit = DEFICITS[speed];
  const floor = safetyFloorKcal(profile);
  const raw = Math.round(maintenanceKcal - deficit);
  const notes = [];
  let target = raw;
  if (target < floor) { target = floor; notes.push('按估算减去缺口为 ' + raw + ' kcal，低于安全下限 ' + floor + ' kcal，已按安全下限给出。'); }
  if (target < MIN_CALORIE_TARGET) target = MIN_CALORIE_TARGET;
  if (target > MAX_CALORIE_TARGET) { notes.push('高于本站预算上限 ' + MAX_CALORIE_TARGET + ' kcal，已按上限给出。'); target = MAX_CALORIE_TARGET; }
  const age = Number(profile?.age);
  const minor = profile?.age !== '' && profile?.age != null && Number.isFinite(age) && age < 18;
  let blocked = '';
  if (flags.abnormal) blocked = '数据波动较大，暂不建议自动套用' + (flags.abnormalReason ? '（' + flags.abnormalReason + '）' : '') + '。';
  else if (minor) blocked = '未满 18 岁不提供自动套用建议，请在家长或专业人士指导下调整。';
  return { speed, deficit, floor, raw, target, notes, minor, canApply: !blocked, blockedReason: blocked };
}

function snapshotTargets(storage, todayKey) {
  const get = (k) => { try { return storage.getItem(k); } catch { return null; } };
  const plan = loadPlanFromStorage(storage, todayKey);
  const weekly = deserializeWeekly(get(WEEKLY_KEY), get(TARGET_STORAGE_KEY) || 1500);
  return {
    plan: plan.calorieTarget,
    weekly: weekly.target,
    raw: {
      plan: get(STORAGE_KEY_PREFIX + todayKey),
      target: get(TARGET_STORAGE_KEY),
      weekly: get(WEEKLY_KEY),
      sync: get(SYNC_KEY),
    },
  };
}

export function loadUndo(storage) {
  try { const u = JSON.parse(storage.getItem(UNDO_KEY)); return u && typeof u === 'object' && u.raw && typeof u.raw === 'object' ? u : null; } catch { return null; }
}

/** 套用建议目标：通过现有 syncTargets 同步，并保存套用前快照供撤销。 */
export function applyCalibration(storage, target, todayKey = formatDateKey()) {
  const before = snapshotTargets(storage, todayKey);
  const r = syncTargets(storage, target, true, todayKey);
  if (!r.ok) return r;
  const undo = { dateKey: todayKey, applied: r.target, before: { plan: before.plan, weekly: before.weekly }, raw: before.raw, savedAt: new Date().toISOString() };
  try { storage.setItem(UNDO_KEY, JSON.stringify(undo)); } catch { /* 撤销记录保存失败时仍视为已套用 */ }
  return { ...r, undo };
}

/** 撤销最近一次套用，恢复套用前的今日搭配、一周餐单与同步值。 */
export function undoCalibration(storage, todayKey = formatDateKey()) {
  const undo = loadUndo(storage);
  if (!undo) return { ok: false, error: '没有可撤销的调整。' };
  try {
    const dateKey = isDateKey(undo.dateKey) ? undo.dateKey : todayKey;
    const restore = (k, v) => { if (v === null || v === undefined) storage.removeItem(k); else storage.setItem(k, v); };
    if (dateKey === todayKey) {
      restore(STORAGE_KEY_PREFIX + dateKey, undo.raw.plan);
    } else {
      // 跨天撤销：只把今天的预算改回原值，不动历史日计划
      const plan = loadPlanFromStorage(storage, todayKey);
      savePlanToStorage(storage, setCalorieTarget(plan, undo.before.plan));
    }
    restore(TARGET_STORAGE_KEY, undo.raw.target);
    restore(WEEKLY_KEY, undo.raw.weekly);
    restore(SYNC_KEY, undo.raw.sync);
    storage.removeItem(UNDO_KEY);
  } catch { return { ok: false, error: '撤销失败，请检查浏览器存储设置。' }; }
  const after = snapshotTargets(storage, todayKey);
  return { ok: true, plan: after.plan, weekly: after.weekly, before: undo.before };
}

export function currentTarget(storage, todayKey = formatDateKey()) {
  const t = resolveTarget(storage, todayKey, todayKey);
  return t.hasTarget ? t.calories : null;
}

export { serializeWeekly };
