import { isDateKey, shiftDateKey } from './dates.mjs';
import {
  STORAGE_KEY_PREFIX, TARGET_STORAGE_KEY, MEAL_SLOTS, VALID_SLOTS, FOOD_LIBRARY,
  clampCalorieTarget, getMacroTargets, formatDateKey, round1, validateCustomFood,
  MIN_CALORIE_TARGET, MAX_CALORIE_TARGET,
} from './planner.mjs';
import { loadSyncedTarget } from './targets.mjs';
import { WEEKLY_KEY } from './weekly.mjs';
import { dishConflicts } from './dishes.mjs';

export const LOG_KEY = 'sancan_food_log_v1';
export const LOG_KIND = 'food-log';
export const STATUS_LABEL = { met: '达标', miss: '未达标', empty: '未记录', 'no-target': '无目标' };
export const RULE_TEXT = '达标规则：当天至少有 1 条打卡记录，并且已有热量目标，实际热量不超过热量目标，实际蛋白质达到蛋白质目标，才算「达标」。有记录但不满足为「未达标」；没有记录为「未记录」；有记录但没有目标为「无目标」。';

const SLOT_LABEL = Object.fromEntries(MEAL_SLOTS.map(s => [s.id, s.label]));
export function slotLabel(slot) { return SLOT_LABEL[slot] || '午餐'; }

export function emptyLog() { return { version: 1, days: {}, weights: {} }; }

export { isDateKey, shiftDateKey } from './dates.mjs';
export function lastNDays(todayKey = formatDateKey(), n = 7) {
  return Array.from({ length: n }, (_, i) => shiftDateKey(todayKey, i - (n - 1)));
}

export function weekdayLabel(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return '周' + '日一二三四五六'[new Date(y, m - 1, d).getDay()];
}

const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

function normalizedWeight(value) {
  const n = num(value);
  return Number.isFinite(n) && n >= 20 && n <= 300 ? round1(n) : null;
}

export function getDayWeight(log, dateKey) {
  return isDateKey(dateKey) ? normalizedWeight(log?.weights?.[dateKey]) : null;
}

export function setDayWeight(log, dateKey, rawValue) {
  if (!isDateKey(dateKey)) return { ok: false, error: '日期无效' };
  const clear = rawValue == null || (typeof rawValue === 'string' && !rawValue.trim());
  const weight = clear ? null : normalizedWeight(rawValue);
  if (!clear && weight === null) return { ok: false, error: '请输入 20–300 kg 的有效体重' };
  const weights = { ...(log?.weights || {}) };
  if (clear) delete weights[dateKey]; else weights[dateKey] = weight;
  return { ok: true, log: { version: 1, days: log?.days || {}, weights }, weight };
}

export function getLatestWeight(log) {
  for (const date of Object.keys(log?.weights || {}).filter(isDateKey).sort().reverse()) {
    const weight = getDayWeight(log, date);
    if (weight !== null) return { date, weight };
  }
  return null;
}

function tolerantWeights(raw) {
  const weights = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return weights;
  for (const [date, value] of Object.entries(raw)) {
    const weight = normalizedWeight(value);
    if (isDateKey(date) && weight !== null) weights[date] = weight;
  }
  return weights;
}

function newId() { return 'log-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }

// 规范化一条记录；strict 时任何不合法都返回原因，否则尽量修正。
function normalizeEntry(e, strict, where) {
  const fail = (reason) => ({ ok: false, error: where + reason });
  if (!e || typeof e !== 'object' || Array.isArray(e)) return fail('不是一条有效记录');
  if (typeof e.name !== 'string' || !e.name.trim()) return fail('缺少食物名称');
  if (e.name.trim().length > 48) return fail('食物名称超过 48 字');
  if (strict && !VALID_SLOTS.has(e.slot)) return fail('餐次无效');
  const limits = [['calories', '热量', 100000], ['protein', '蛋白质', 10000], ['carbs', '碳水', 10000], ['fat', '脂肪', 10000]];
  const out = {};
  for (const [key, label, max] of limits) {
    const raw = e[key] === undefined || e[key] === null || e[key] === '' ? (key === 'calories' ? NaN : 0) : num(e[key]);
    if (!Number.isFinite(raw) || raw < 0 || raw > max) {
      if (strict || key === 'calories') return fail(label + '不是有效数字');
      out[key] = 0;
    } else out[key] = key === 'calories' ? Math.round(raw) : round1(raw);
  }
  let servings = e.servings === undefined || e.servings === null ? 1 : num(e.servings);
  if (!Number.isFinite(servings) || servings <= 0 || servings > 20) {
    if (strict) return fail('份数不是有效数字');
    servings = 1;
  }
  if (strict && typeof e.repeatSourceEntryId === 'string' && e.repeatSourceEntryId.length > 80) return fail('复记来源记录 ID 超过 80 字符');
  return {
    ok: true,
    item: {
      id: typeof e.id === 'string' && e.id ? e.id.slice(0, 80) : newId(),
      slot: VALID_SLOTS.has(e.slot) ? e.slot : 'lunch',
      name: e.name.trim(),
      portion: typeof e.portion === 'string' && e.portion ? e.portion.slice(0, 24) : '1份',
      ...out,
      servings: round1(servings),
      source: typeof e.source === 'string' ? e.source.slice(0, 20) : 'custom',
      ...(typeof e.planEntryId === 'string' && e.planEntryId ? { planEntryId: e.planEntryId.slice(0, 80) } : {}),
      ...(e.source === 'repeat' && isDateKey(e.repeatSourceDate) && typeof e.repeatSourceEntryId === 'string' && e.repeatSourceEntryId && e.repeatSourceEntryId.length <= 80 ? { repeatSourceDate: e.repeatSourceDate, repeatSourceEntryId: e.repeatSourceEntryId } : {}),
    },
  };
}

export function loadLog(storage) {
  try {
    const raw = storage.getItem(LOG_KEY);
    if (!raw) return emptyLog();
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !data.days || typeof data.days !== 'object' || Array.isArray(data.days)) return emptyLog();
    const days = {};
    for (const [key, list] of Object.entries(data.days)) {
      if (!isDateKey(key) || !Array.isArray(list)) continue;
      const items = list.map(e => normalizeEntry(e, false, '')).filter(r => r.ok).map(r => r.item);
      if (items.length) days[key] = items;
    }
    return { version: 1, days, weights: tolerantWeights(data.weights) };
  } catch { return emptyLog(); }
}

export function saveLog(storage, log) {
  try { storage.setItem(LOG_KEY, JSON.stringify({ version: 1, days: log.days || {}, weights: log.weights || {} })); return true; } catch { return false; }
}

export function dayEntries(log, dateKey) { return (log?.days && Array.isArray(log.days[dateKey])) ? log.days[dateKey] : []; }

export function summarizeEntries(entries = []) {
  let calories = 0, protein = 0, carbs = 0, fat = 0;
  for (const e of entries) {
    const s = Number(e.servings) > 0 ? Number(e.servings) : 1;
    calories += (Number(e.calories) || 0) * s;
    protein += (Number(e.protein) || 0) * s;
    carbs += (Number(e.carbs) || 0) * s;
    fat += (Number(e.fat) || 0) * s;
  }
  return { calories: Math.round(calories), protein: round1(protein), carbs: round1(carbs), fat: round1(fat), count: entries.length };
}

function readJSON(storage, key) { try { const raw = storage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; } }
function validBudget(v) { const n = Number(v); return Number.isInteger(n) && n >= MIN_CALORIE_TARGET && n <= MAX_CALORIE_TARGET; }

// 解析某天的目标。过去某天若自己的日计划有存档，用那天的预算；否则用当前目标。
export function resolveTarget(storage, dateKey, todayKey = formatDateKey()) {
  const none = { hasTarget: false, calories: null, protein: null, source: '' };
  if (!storage) return none;
  let calories = null, source = '';
  try {
    if (dateKey !== todayKey) {
      const own = readJSON(storage, STORAGE_KEY_PREFIX + dateKey);
      if (own && typeof own === 'object' && validBudget(own.calorieTarget)) { calories = Number(own.calorieTarget); source = '当天的今日搭配预算'; }
    }
    if (calories === null) {
      const today = readJSON(storage, STORAGE_KEY_PREFIX + todayKey);
      const savedRaw = storage.getItem(TARGET_STORAGE_KEY);
      if (today && typeof today === 'object' && validBudget(today.calorieTarget)) { calories = Number(today.calorieTarget); source = '今日搭配预算'; }
      else if (savedRaw !== null && validBudget(savedRaw)) { calories = Number(savedRaw); source = '已保存的热量预算'; }
      else {
        const synced = loadSyncedTarget(storage);
        if (synced !== null) { calories = synced; source = '热量目标计算器同步值'; }
        else {
          const weekly = readJSON(storage, WEEKLY_KEY);
          if (weekly && typeof weekly === 'object' && validBudget(weekly.target)) { calories = Number(weekly.target); source = '一周餐单热量上限'; }
        }
      }
    }
  } catch { return none; }
  if (calories === null) return none;
  calories = clampCalorieTarget(calories);
  return { hasTarget: true, calories, protein: getMacroTargets(calories).protein, source };
}

export function computeGap(totals, target) {
  if (!target || !target.hasTarget) return null;
  const cal = Math.round(target.calories - totals.calories);
  const pro = round1(target.protein - totals.protein);
  return {
    calories: { target: target.calories, actual: totals.calories, diff: cal, over: cal < 0, text: cal < 0 ? '超出 ' + (-cal) + ' kcal' : cal === 0 ? '刚好达到目标' : '还可吃 ' + cal + ' kcal' },
    protein: { target: target.protein, actual: totals.protein, diff: pro, met: pro <= 0, text: pro > 0 ? '还差 ' + pro + ' g' : pro === 0 ? '刚好达标' : '已达标，多 ' + round1(-pro) + ' g' },
  };
}

export function dayStatus(entries, target) {
  if (!entries || !entries.length) return 'empty';
  if (!target || !target.hasTarget) return 'no-target';
  const t = summarizeEntries(entries);
  return t.calories <= target.calories && t.protein >= target.protein ? 'met' : 'miss';
}

export function buildTrend(storage, log, todayKey = formatDateKey(), n = 7) {
  const days = lastNDays(todayKey, n).map(dateKey => {
    const entries = dayEntries(log, dateKey);
    const target = resolveTarget(storage, dateKey, todayKey);
    const totals = summarizeEntries(entries);
    const status = dayStatus(entries, target);
    return { dateKey, weekday: weekdayLabel(dateKey), entries, totals, target, status, label: STATUS_LABEL[status], gap: computeGap(totals, target) };
  });
  return {
    days,
    metDays: days.filter(d => d.status === 'met').length,
    loggedDays: days.filter(d => d.entries.length).length,
  };
}

export function buildWeightTrend(storage, log, todayKey = formatDateKey(), n = 7) {
  const trend = buildTrend(storage, log, todayKey, n);
  const points = trend.days.map(d => ({ dateKey: d.dateKey, weight: getDayWeight(log, d.dateKey) })).filter(p => p.weight !== null);
  const startWeight = points.length ? points[0].weight : null;
  const latestWeight = points.length ? points[points.length - 1].weight : null;
  const change = points.length >= 2 ? round1(latestWeight - startWeight) : null;
  const logged = trend.days.filter(d => d.entries.length);
  return { points, startWeight, latestWeight, change,
    changeText: change === null ? null : (change > 0 ? '+' : '') + change.toFixed(1) + ' kg',
    avgCalories: logged.length ? Math.round(logged.reduce((sum, d) => sum + d.totals.calories, 0) / logged.length) : null,
    loggedDays: trend.loggedDays, metDays: trend.metDays };
}

function putDay(log, dateKey, entries) {
  const days = { ...(log.days || {}) };
  if (entries.length) days[dateKey] = entries; else delete days[dateKey];
  return { version: 1, days, weights: log.weights || {} };
}

export function addLogEntry(log, dateKey, food, slot, servings = 1) {
  const s = Number(servings);
  const entry = normalizeEntry({ ...food, repeatSourceDate: undefined, repeatSourceEntryId: undefined, slot: VALID_SLOTS.has(slot) ? slot : (VALID_SLOTS.has(food?.defaultSlot) ? food.defaultSlot : 'lunch'), servings: Number.isFinite(s) && s > 0 ? Math.min(20, s) : 1, id: newId() }, false, '');
  if (!entry.ok) return { ok: false, error: entry.error || '无法添加' };
  return { ok: true, entry: entry.item, log: putDay(log, dateKey, [...dayEntries(log, dateKey), entry.item]) };
}

export function addCustomToLog(log, dateKey, input) {
  const result = validateCustomFood(input);
  if (!result.ok) return result;
  return addLogEntry(log, dateKey, { ...result.item, source: 'custom' }, input?.slot, input?.servings ?? 1);
}

export function addDishToLog(log, dateKey, dish, slot, avoid) {
  const conflicts = dishConflicts(dish, avoid);
  if (conflicts.length) return { ok: false, error: '「' + dish.name + '」含忌口：' + conflicts.join('、') + '，不能加入打卡。' };
  return addLogEntry(log, dateKey, { ...dish, source: 'dish' }, slot, 1);
}

export function removeLogEntry(log, dateKey, id) {
  return putDay(log, dateKey, dayEntries(log, dateKey).filter(e => e.id !== id));
}

export function changeServings(log, dateKey, id, delta) {
  const next = [];
  for (const e of dayEntries(log, dateKey)) {
    if (e.id !== id) { next.push(e); continue; }
    const s = round1(e.servings + delta);
    if (s > 0) next.push({ ...e, servings: Math.min(20, s) });
  }
  return putDay(log, dateKey, next);
}

// 查找选中日期之前最近的有记录日期。
export function findRepeatSourceDate(log, targetDate) {
  if (!isDateKey(targetDate)) return null;
  return Object.keys(log?.days || {}).filter(key => isDateKey(key) && key < targetDate && dayEntries(log, key).length).sort().pop() || null;
}

export function repeatPreviousDay(log, targetDate, slot) {
  const sourceDate = findRepeatSourceDate(log, targetDate);
  if (!sourceDate) return { log, added: 0, skipped: 0, total: 0, sourceDate: null, entries: [] };
  const source = dayEntries(log, sourceDate).filter(e => !slot || e.slot === slot);
  const next = [...dayEntries(log, targetDate)];
  const seen = new Set(next.filter(e => e.source === 'repeat' && e.repeatSourceDate === sourceDate).map(e => e.repeatSourceEntryId));
  const ids = new Set(Object.values(log?.days || {}).flatMap(day => Array.isArray(day) ? day.map(e => e.id) : []));
  const entries = [];
  let skipped = 0, failed = 0;
  for (const e of source) {
    if (seen.has(e.id)) { skipped++; continue; }
    let id;
    do { id = newId(); } while (ids.has(id));
    const r = normalizeEntry({ ...e, id, source: 'repeat', planEntryId: undefined, repeatSourceDate: sourceDate, repeatSourceEntryId: e.id }, false, '');
    if (!r.ok) { failed++; continue; }
    ids.add(id); seen.add(e.id); next.push(r.item); entries.push(r.item);
  }
  return { log: putDay(log, targetDate, next), added: entries.length, skipped, total: source.length, sourceDate, entries, ...(failed ? { failed } : {}) };
}

// 从某天的今日搭配一键打卡。同一计划条目只记一次。
export function checkInFromPlan(log, plan, dateKey) {
  const day = dayEntries(log, dateKey);
  const seen = new Set(day.map(e => e.planEntryId).filter(Boolean));
  const planEntries = Array.isArray(plan?.entries) ? plan.entries : [];
  let added = 0, skipped = 0;
  const next = [...day];
  for (const e of planEntries) {
    if (e.id && seen.has(e.id)) { skipped++; continue; }
    const r = normalizeEntry({ ...e, id: newId(), source: 'plan', planEntryId: e.id }, false, '');
    if (!r.ok) { skipped++; continue; }
    next.push(r.item);
    if (e.id) seen.add(e.id);
    added++;
  }
  return { log: putDay(log, dateKey, next), added, skipped, total: planEntries.length };
}

export function checkInFromWeeklyDay(log, day, dateKey) {
  const entries = dayEntries(log, dateKey);
  const seen = new Set(entries.filter(e => e.source === 'weekly').map(e => e.slot));
  const meals = ['breakfast', 'lunch', 'dinner'].filter(slot => day?.meals?.[slot]);
  const next = [...entries];
  let added = 0, skipped = 0;
  for (const slot of meals) {
    const meal = day.meals[slot];
    const planEntryId = `weekly:${slot}:${meal.id}`;
    if (seen.has(slot)) { skipped++; continue; }
    const result = normalizeEntry({ ...meal, id: newId(), slot, servings: 1, source: 'weekly', planEntryId }, false, '');
    if (!result.ok) { skipped++; continue; }
    next.push(result.item); seen.add(slot); added++;
  }
  return { log: putDay(log, dateKey, next), added, skipped, total: meals.length };
}

export function exportLog(log, now = new Date()) {
  return JSON.stringify({ app: 'sancan', kind: LOG_KIND, version: 1, exportedAt: now.toISOString(), days: log.days || {}, weights: log.weights || {} }, null, 2);
}

export function exportFileName(todayKey = formatDateKey()) { return 'sancan-food-log-' + todayKey + '.json'; }

export function countLog(log) {
  const days = Object.values(log?.days || {});
  return { days: days.filter(d => d.length).length, entries: days.reduce((a, d) => a + d.length, 0) };
}

// 严格校验导入文件。失败时返回原因，调用方不得写入。
export function validateImport(text) {
  const reject = (reason) => ({ ok: false, error: '恢复失败：' + reason + '。已有记录未改动。' });
  if (typeof text !== 'string' || !text.trim()) return reject('文件是空的');
  let data;
  try { data = JSON.parse(text); } catch { return reject('文件不是有效的 JSON'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return reject('文件内容不是打卡数据对象');
  if (data.kind !== LOG_KIND) return reject('这不是三餐签的饮食打卡导出文件');
  if (data.version !== 1) return reject('不支持的版本 ' + String(data.version).slice(0, 20));
  if (!data.days || typeof data.days !== 'object' || Array.isArray(data.days)) return reject('缺少打卡记录列表');
  const keys = Object.keys(data.days);
  if (keys.length > 3660) return reject('记录天数过多');
  const days = {};
  for (const key of keys) {
    if (!isDateKey(key)) return reject('日期「' + key.slice(0, 20) + '」不是有效的 YYYY-MM-DD');
    const list = data.days[key];
    if (!Array.isArray(list)) return reject(key + ' 的记录不是列表');
    if (list.length > 500) return reject(key + ' 的记录条数过多');
    const items = [];
    for (let i = 0; i < list.length; i++) {
      const r = normalizeEntry(list[i], true, key + ' 第 ' + (i + 1) + ' 条');
      if (!r.ok) return reject(r.error.replace(/(热量|蛋白质|碳水|脂肪|份数)不是有效数字$/, '$1不是有效数字'));
      items.push(r.item);
    }
    if (items.length) days[key] = items;
  }
  const weights = {};
  if (data.weights !== undefined) {
    if (!data.weights || typeof data.weights !== 'object' || Array.isArray(data.weights)) return reject('体重数据格式不正确');
    for (const [date, value] of Object.entries(data.weights)) {
      if (!isDateKey(date)) return reject('体重日期「' + date.slice(0, 20) + '」无效');
      const weight = normalizedWeight(value);
      if (weight === null) return reject(date + ' 的体重无效');
      weights[date] = weight;
    }
  }
  if (data.targets !== undefined) {
    if (!data.targets || typeof data.targets !== 'object' || Array.isArray(data.targets)) return reject('目标数据格式不正确');
    for (const [k, v] of Object.entries(data.targets)) if (!isDateKey(k) || !validBudget(v)) return reject('目标数据中 ' + k.slice(0, 20) + ' 的热量目标无效');
  }
  return { ok: true, log: { version: 1, days, weights }, counts: countLog({ days }) };
}

export function mergeLogs(current, incoming) {
  const days = { ...(current.days || {}) };
  let added = 0, skipped = 0;
  for (const [key, list] of Object.entries(incoming.days || {})) {
    const existing = [...(days[key] || [])];
    const ids = new Set(existing.map(e => e.id));
    for (const e of list) {
      if (ids.has(e.id)) { skipped++; continue; }
      existing.push(e); ids.add(e.id); added++;
    }
    if (existing.length) days[key] = existing;
  }
  const weights = { ...(current.weights || {}) };
  for (const [date, weight] of Object.entries(incoming.weights || {})) {
    if (!Object.hasOwn(weights, date)) weights[date] = weight;
  }
  return { log: { version: 1, days, weights }, added, skipped };
}

export const TAKEOUT_HOME_FOODS = FOOD_LIBRARY.filter(f => f.category === 'takeout' || f.category === 'home');
