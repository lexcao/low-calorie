import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyPlan, addEntryToPlan, serializePlan, TARGET_STORAGE_KEY, STORAGE_KEY_PREFIX } from '../src/helper/planner.mjs';
import {
  LOG_KEY, emptyLog, loadLog, saveLog, summarizeEntries, resolveTarget, computeGap, dayStatus, buildTrend,
  checkInFromPlan, checkInFromWeeklyDay, addLogEntry, addCustomToLog, addDishToLog, removeLogEntry, exportLog, validateImport, mergeLogs,
  lastNDays, isDateKey, dayEntries, findRepeatSourceDate, repeatPreviousDay, getDayWeight, setDayWeight, getLatestWeight, buildWeightTrend, changeServings, countLog,
} from '../src/helper/log.mjs';

function mem(init = {}) { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; }
const food = (name, calories, protein, extra = {}) => ({ name, calories, protein, carbs: 10, fat: 5, portion: '1份', ...extra });

test('打卡汇总按份数折算', () => {
  const t = summarizeEntries([{ ...food('米饭', 174, 3.9), servings: 2 }, { ...food('鸡蛋', 72, 6.3), servings: 0.5 }]);
  assert.equal(t.calories, 174 * 2 + 36);
  assert.equal(t.protein, 11);
  assert.equal(t.count, 2);
  assert.deepEqual(summarizeEntries([]), { calories: 0, protein: 0, carbs: 0, fat: 0, count: 0 });
});

test('一键打卡复制今日搭配，重复点击不重复计入', () => {
  let plan = createEmptyPlan('2026-12-25', 1600);
  plan = addEntryToPlan(plan, food('鸡胸肉轻食沙拉', 340, 32), 'lunch');
  plan = addEntryToPlan(plan, food('鸡蛋', 72, 6.3), 'breakfast');
  plan = addEntryToPlan(plan, food('鸡蛋', 72, 6.3), 'breakfast'); // servings 2
  const first = checkInFromPlan(emptyLog(), plan, '2026-12-25');
  assert.equal(first.added, 2);
  assert.equal(summarizeEntries(dayEntries(first.log, '2026-12-25')).calories, 340 + 144);
  const second = checkInFromPlan(first.log, plan, '2026-12-25');
  assert.equal(second.added, 0);
  assert.equal(second.skipped, 2);
  assert.equal(dayEntries(second.log, '2026-12-25').length, 2);
  const empty = checkInFromPlan(emptyLog(), createEmptyPlan('2026-12-25'), '2026-12-25');
  assert.equal(empty.added, 0);
});

test('当日热量与蛋白质缺口', () => {
  const target = { hasTarget: true, calories: 1600, protein: 120 };
  let g = computeGap({ calories: 1000, protein: 80 }, target);
  assert.equal(g.calories.text, '还可吃 600 kcal');
  assert.equal(g.protein.text, '还差 40 g');
  g = computeGap({ calories: 1750, protein: 130 }, target);
  assert.equal(g.calories.text, '超出 150 kcal');
  assert.equal(g.protein.text, '已达标，多 10 g');
  assert.equal(computeGap({ calories: 0, protein: 0 }, { hasTarget: false }), null);
});

test('目标解析优先级与没有目标', () => {
  assert.equal(resolveTarget(mem(), '2026-12-25', '2026-12-25').hasTarget, false);
  const weekly = mem({ sancan_weekly_plan_v1: JSON.stringify({ target: 1800 }) });
  assert.equal(resolveTarget(weekly, '2026-12-25', '2026-12-25').calories, 1800);
  const synced = mem({ sancan_target_sync_v1: '1957', sancan_weekly_plan_v1: JSON.stringify({ target: 1800 }) });
  assert.equal(resolveTarget(synced, '2026-12-25', '2026-12-25').calories, 1957);
  const saved = mem({ [TARGET_STORAGE_KEY]: '1500', sancan_target_sync_v1: '1957' });
  assert.equal(resolveTarget(saved, '2026-12-25', '2026-12-25').calories, 1500);
  const plan = createEmptyPlan('2026-12-25', 1700);
  const withPlan = mem({ [STORAGE_KEY_PREFIX + '2026-12-25']: serializePlan(plan), [TARGET_STORAGE_KEY]: '1500' });
  const t = resolveTarget(withPlan, '2026-12-25', '2026-12-25');
  assert.equal(t.calories, 1700);
  assert.equal(t.protein, Math.round(1700 * 0.3 / 4));
  assert.equal(t.source, '今日搭配预算');
  // 过去某天有自己的日计划预算
  const past = createEmptyPlan('2026-12-22', 1400);
  withPlan.setItem(STORAGE_KEY_PREFIX + '2026-12-22', serializePlan(past));
  assert.equal(resolveTarget(withPlan, '2026-12-22', '2026-12-25').calories, 1400);
  assert.equal(resolveTarget(withPlan, '2026-12-23', '2026-12-25').calories, 1700);
  // 损坏数据不抛异常
  assert.equal(resolveTarget(mem({ [STORAGE_KEY_PREFIX + '2026-12-25']: '{bad', [TARGET_STORAGE_KEY]: 'abc' }), '2026-12-25', '2026-12-25').hasTarget, false);
});

test('达标规则', () => {
  const target = { hasTarget: true, calories: 1600, protein: 120 };
  assert.equal(dayStatus([], target), 'empty');
  assert.equal(dayStatus([food('a', 100, 10)], { hasTarget: false }), 'no-target');
  assert.equal(dayStatus([{ ...food('a', 1500, 125), servings: 1 }], target), 'met');
  assert.equal(dayStatus([{ ...food('a', 1700, 125), servings: 1 }], target), 'miss');
  assert.equal(dayStatus([{ ...food('a', 1500, 100), servings: 1 }], target), 'miss');
});

test('近 7 天趋势跨月，状态一致', () => {
  assert.deepEqual(lastNDays('2027-01-02'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(isDateKey('2026-02-30'), false);
  const storage = mem({ [TARGET_STORAGE_KEY]: '1600' });
  let log = emptyLog();
  log = addLogEntry(log, '2027-01-02', food('达标餐', 1500, 130), 'lunch').log;
  log = addLogEntry(log, '2027-01-01', food('超标餐', 1900, 130), 'lunch').log;
  log = addLogEntry(log, '2026-12-30', food('蛋白不足', 1200, 60), 'lunch').log;
  const trend = buildTrend(storage, log, '2027-01-02');
  assert.equal(trend.days.length, 7);
  assert.deepEqual(trend.days.map(d => d.status), ['empty', 'empty', 'empty', 'miss', 'empty', 'miss', 'met']);
  assert.equal(trend.metDays, 1);
  assert.equal(trend.loggedDays, 3);
  const noTarget = buildTrend(mem(), log, '2027-01-02');
  assert.equal(noTarget.days[6].status, 'no-target');
  assert.equal(noTarget.days[0].status, 'empty');
});

test('localStorage 持久化与损坏容错', () => {
  const s = mem();
  const log = addLogEntry(emptyLog(), '2026-12-25', food('豆浆', 96, 9), 'breakfast').log;
  assert.equal(saveLog(s, log), true);
  assert.equal(dayEntries(loadLog(s), '2026-12-25')[0].name, '豆浆');
  s.setItem(LOG_KEY, '{broken');
  assert.deepEqual(loadLog(s), emptyLog());
  const removed = removeLogEntry(log, '2026-12-25', dayEntries(log, '2026-12-25')[0].id);
  assert.equal(dayEntries(removed, '2026-12-25').length, 0);
});

test('导出与恢复校验', () => {
  let log = addLogEntry(emptyLog(), '2026-12-25', food('豆浆', 96, 9), 'breakfast').log;
  log = addLogEntry(log, '2026-12-24', food('便当', 430, 31), 'lunch').log;
  const text = exportLog(log, new Date('2026-12-25T00:00:00Z'));
  const parsed = JSON.parse(text);
  assert.equal(parsed.kind, 'food-log');
  assert.equal(parsed.version, 1);
  const ok = validateImport(text);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.counts, { days: 2, entries: 2 });
  assert.equal(dayEntries(ok.log, '2026-12-24')[0].name, '便当');

  const bad = [
    ['', /空/],
    ['not json', /JSON/],
    ['[]', /对象/],
    [JSON.stringify({ kind: 'other', version: 1, days: {} }), /不是三餐签/],
    [JSON.stringify({ kind: 'food-log', version: 2, days: {} }), /版本/],
    [JSON.stringify({ kind: 'food-log', version: 1, days: [] }), /列表/],
    [JSON.stringify({ kind: 'food-log', version: 1, days: { '2026-13-01': [] } }), /日期/],
    [JSON.stringify({ kind: 'food-log', version: 1, days: { '2026-12-24': {} } }), /不是列表/],
    [JSON.stringify({ kind: 'food-log', version: 1, days: { '2026-12-25': [], '2026-12-24': [{ name: 'x', slot: 'lunch', calories: 'abc' }] } }), /2026-12-24 第 1 条热量不是有效数字/],
    [JSON.stringify({ kind: 'food-log', version: 1, days: { '2026-12-24': [{ name: 'x', slot: 'brunch', calories: 10 }] } }), /餐次/],
    [JSON.stringify({ kind: 'food-log', version: 1, days: { '2026-12-24': [{ name: '', slot: 'lunch', calories: 10 }] } }), /名称/],
    [JSON.stringify({ kind: 'food-log', version: 1, days: { '2026-12-24': [{ name: 'x', slot: 'lunch', calories: -3 }] } }), /热量/],
    [JSON.stringify({ kind: 'food-log', version: 1, days: { '2026-12-24': [{ name: 'x', slot: 'lunch', calories: 10, protein: 'NaN' }] } }), /蛋白质/],
  ];
  for (const [input, re] of bad) {
    const r = validateImport(input);
    assert.equal(r.ok, false, input);
    assert.match(r.error, re, input);
    assert.match(r.error, /已有记录未改动/);
  }
});

test('合并恢复按 id 去重', () => {
  const a = addLogEntry(emptyLog(), '2026-12-25', food('豆浆', 96, 9), 'breakfast').log;
  const b = addLogEntry(a, '2026-12-25', food('便当', 430, 31), 'lunch').log;
  const m = mergeLogs(b, a);
  assert.equal(m.added, 0);
  assert.equal(m.skipped, 1);
  const c = addLogEntry(emptyLog(), '2026-12-23', food('苹果', 94, 0.5), 'snack').log;
  const m2 = mergeLogs(b, c);
  assert.equal(m2.added, 1);
  assert.equal(dayEntries(m2.log, '2026-12-25').length, 2);
});

test('手填校验与菜品库忌口拦截', () => {
  const bad = addCustomToLog(emptyLog(), '2026-12-25', { name: '', calories: 100 });
  assert.equal(bad.ok, false);
  const ok = addCustomToLog(emptyLog(), '2026-12-25', { name: '牛肉粉', slot: 'lunch', calories: '520', protein: '25' });
  assert.equal(ok.ok, true);
  assert.equal(summarizeEntries(dayEntries(ok.log, '2026-12-25')).calories, 520);
  const dish = { id: 'd1', name: '虾仁滑蛋', calories: 220, protein: 20, carbs: 3, fat: 12, ingredients: ['虾仁', '鸡蛋'] };
  const blocked = addDishToLog(emptyLog(), '2026-12-25', dish, 'lunch', ['虾']);
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /含忌口：虾/);
  const allowed = addDishToLog(emptyLog(), '2026-12-25', dish, 'lunch', ['牛肉']);
  assert.equal(allowed.ok, true);
});


test('一周餐单按日期和餐次去重，只记已安排的餐', () => {
  const meal = food('餐食', 230, 12, { id: 'same', carbs: 22, fat: 5 });
  const day = { meals: { lunch: meal, dinner: meal } };
  const first = checkInFromWeeklyDay(emptyLog(), day, '2026-12-30');
  assert.deepEqual([first.added, first.skipped, first.total], [2, 0, 2]);
  const entries = dayEntries(first.log, '2026-12-30');
  assert.deepEqual(entries.map(e => e.planEntryId), ['weekly:lunch:same', 'weekly:dinner:same']);
  assert.deepEqual(entries.map(e => e.slot), ['lunch', 'dinner']);
  assert.equal(entries[0].source, 'weekly');
  assert.equal(entries[0].servings, 1);
  assert.deepEqual([entries[0].calories, entries[0].protein, entries[0].carbs, entries[0].fat], [230, 12, 22, 5]);
  const repeat = checkInFromWeeklyDay(first.log, day, '2026-12-30');
  assert.deepEqual([repeat.added, repeat.skipped], [0, 2]);
  const otherDate = checkInFromWeeklyDay(repeat.log, day, '2026-12-31');
  assert.equal(otherDate.added, 2);
  const changed = checkInFromWeeklyDay(otherDate.log, { meals: { lunch: { ...meal, id: 'new' }, dinner: meal } }, '2026-12-30');
  assert.deepEqual([changed.added, changed.skipped], [0, 2]);
  assert.equal(checkInFromWeeklyDay(changed.log, { meals: {} }, '2026-12-30').total, 0);
});

test('换掉午餐后再次记入，保留原来的三餐', () => {
  const meal = food('原餐', 230, 12, { id: 'original' });
  const day = { meals: { breakfast: meal, lunch: meal, dinner: meal } };
  const first = checkInFromWeeklyDay(emptyLog(), day, '2026-12-30');
  const changed = checkInFromWeeklyDay(first.log, {
    meals: { ...day.meals, lunch: food('新午餐', 300, 15, { id: 'replacement' }) },
  }, '2026-12-30');
  assert.deepEqual([changed.added, changed.skipped, changed.total], [0, 3, 3]);
  const lunches = dayEntries(changed.log, '2026-12-30').filter(e => e.slot === 'lunch');
  assert.equal(lunches.length, 1);
  assert.equal(lunches[0].planEntryId, 'weekly:lunch:original');
});

test('同餐次的非一周餐单记录不阻止记入', () => {
  const date = '2026-12-30';
  const manual = addCustomToLog(emptyLog(), date, { name: '手动午餐', slot: 'lunch', calories: 300 });
  const meal = food('餐单午餐', 230, 12, { id: 'lunch' });
  const result = checkInFromWeeklyDay(manual.log, { meals: { lunch: meal } }, date);
  assert.deepEqual([result.added, result.skipped, result.total], [1, 0, 1]);
  assert.deepEqual(dayEntries(result.log, date).map(e => e.source), ['custom', 'weekly']);
});

test('其他日期的一周餐单记录不阻止当天记入', () => {
  const meal = food('午餐', 230, 12, { id: 'lunch' });
  const day = { meals: { lunch: meal } };
  const first = checkInFromWeeklyDay(emptyLog(), day, '2026-12-29');
  const result = checkInFromWeeklyDay(first.log, day, '2026-12-30');
  assert.deepEqual([result.added, result.skipped, result.total], [1, 0, 1]);
  assert.equal(dayEntries(result.log, '2026-12-30')[0].source, 'weekly');
});

test('复记来源查找只取最近的有效历史日期', () => {
  const log = { version: 1, days: { '2026-12-30': [food('餐食', 100, 5)], '2026-12-31': [], '2027-01-01': [food('当天', 100, 5)], '2027-01-02': [food('未来', 100, 5)], '2026-12-32': [food('无效', 100, 5)] } };
  assert.equal(findRepeatSourceDate(log, '2026-12-31'), '2026-12-30');
  assert.equal(findRepeatSourceDate(log, '2027-01-01'), '2026-12-30');
  assert.equal(findRepeatSourceDate(log, '2026-12-30'), null);
  assert.equal(findRepeatSourceDate(log, 'invalid'), null);
  assert.deepEqual(repeatPreviousDay(log, '2026-12-30'), { log, added: 0, skipped: 0, total: 0, sourceDate: null, entries: [] });
});

test('按餐次和整天复记，删除或新增后只补缺失项', () => {
  const sourceDate = '2026-12-30', target = '2026-12-31';
  let log = addLogEntry(emptyLog(), sourceDate, food('豆浆', 96, 9, { portion: '一杯' }), 'breakfast', 2).log;
  log = addLogEntry(log, sourceDate, food('米饭', 174, 4), 'lunch').log;
  const snapshot = JSON.stringify(log);
  const first = repeatPreviousDay(log, target, 'breakfast');
  assert.deepEqual([first.added, first.skipped, first.total], [1, 0, 1]);
  assert.equal(JSON.stringify(log), snapshot);
  const original = dayEntries(log, sourceDate)[0], copied = first.entries[0];
  for (const key of ['name', 'slot', 'portion', 'calories', 'protein', 'carbs', 'fat', 'servings']) assert.equal(copied[key], original[key]);
  assert.notEqual(copied.id, original.id);
  const manual = addLogEntry(first.log, target, { ...copied }, 'breakfast', 2);
  assert.equal(manual.entry.repeatSourceDate, undefined);
  const full = repeatPreviousDay(manual.log, target);
  assert.deepEqual([full.added, full.skipped, full.total], [1, 1, 2]);
  const again = repeatPreviousDay(full.log, target);
  assert.deepEqual([again.added, again.skipped], [0, 2]);
  const deleted = removeLogEntry(again.log, target, copied.id);
  const restored = repeatPreviousDay(deleted, target);
  assert.deepEqual([restored.added, restored.skipped], [1, 1]);
  const expanded = addLogEntry(restored.log, sourceDate, food('水果', 80, 1), 'snack').log;
  const more = repeatPreviousDay(expanded, target);
  assert.deepEqual([more.added, more.skipped], [1, 2]);
  assert.equal(dayEntries(more.log, target).length, 4);
});

test('复记来源标识经过存储、导出导入及链式复记后仍可去重', () => {
  const id = 'x'.repeat(80), sourceDate = '2026-12-29', target = '2026-12-30';
  const log = { version: 1, days: { [sourceDate]: [{ ...food('餐食', 200, 12), id, slot: 'lunch', servings: 1, planEntryId: 'plan-id' }] } };
  const first = repeatPreviousDay(log, target);
  assert.equal(first.entries[0].repeatSourceEntryId, id);
  assert.equal(first.entries[0].planEntryId, undefined);
  const storage = mem(); saveLog(storage, first.log);
  const loaded = loadLog(storage);
  assert.equal(dayEntries(loaded, target)[0].repeatSourceEntryId, id);
  assert.equal(repeatPreviousDay(loaded, target).skipped, 1);
  const imported = validateImport(exportLog(loaded));
  assert.equal(imported.ok, true);
  assert.equal(dayEntries(imported.log, target)[0].repeatSourceEntryId, id);
  assert.equal(repeatPreviousDay(imported.log, target).skipped, 1);
  const chained = repeatPreviousDay(imported.log, '2026-12-31');
  assert.equal(chained.entries[0].repeatSourceDate, target);
  assert.equal(chained.entries[0].repeatSourceEntryId, first.entries[0].id);
  assert.equal(repeatPreviousDay(chained.log, '2026-12-31').skipped, 1);
});


test('体重记录校验、修改、清空与最近日期', () => {
  const original = emptyLog();
  let r = setDayWeight(original, '2026-12-20', '68.46');
  assert.equal(r.weight, 68.5); assert.deepEqual(original.weights, {});
  let log = setDayWeight(r.log, '2026-12-29', 67).log;
  log = setDayWeight(log, '2026-12-20', 69).log;
  assert.equal(getDayWeight(log, '2026-12-20'), 69);
  assert.deepEqual(getLatestWeight(log), { date: '2026-12-29', weight: 67 });
  assert.equal(getLatestWeight(emptyLog()), null);
  assert.deepEqual(getLatestWeight({ weights: { 'bad': 100, '2026-12-30': Infinity, '2026-12-29': 67 } }), { date: '2026-12-29', weight: 67 });
  for (const value of [19.9, 300.1, 'abc', NaN, Infinity, true]) assert.equal(setDayWeight(log, '2026-12-29', value).ok, false);
  assert.equal(setDayWeight(log, 'bad', 68).ok, false);
  for (const value of ['', '  ', null, undefined]) {
    r = setDayWeight(log, '2026-12-29', value);
    assert.equal(r.weight, null); assert.equal(getDayWeight(r.log, '2026-12-29'), null);
  }
});

test('体重备份兼容、校验与合并', () => {
  const old = { kind: 'food-log', version: 1, days: {} };
  assert.deepEqual(loadLog(mem({ [LOG_KEY]: JSON.stringify(old) })).weights, {});
  const importedOld = validateImport(JSON.stringify(old));
  assert.deepEqual(importedOld.log.weights, {});
  assert.deepEqual(mergeLogs(emptyLog(), importedOld.log).log.weights, {});
  assert.deepEqual(countLog(importedOld.log), { days: 0, entries: 0 });
  const log = setDayWeight(emptyLog(), '2026-12-29', 68.46).log;
  const imported = validateImport(exportLog(log));
  assert.deepEqual(imported.log.weights, { '2026-12-29': 68.5 });
  const other = { ...emptyLog(), weights: { '2026-12-29': 70, '2026-12-28': 71 } };
  assert.deepEqual(mergeLogs(log, other).log.weights, { '2026-12-29': 68.5, '2026-12-28': 71 });
  for (const weights of [[], null, { bad: 68 }, { '2026-12-29': 301 }, { '2026-12-29': 'abc' }]) {
    const result = validateImport(JSON.stringify({ ...old, weights }));
    assert.equal(result.ok, false); assert.match(result.error, /^恢复失败：.*已有记录未改动。$/);
  }
  assert.deepEqual(validateImport(JSON.stringify({ ...old, weights: { '2026-12-29': '68.46' } })).log.weights, { '2026-12-29': 68.5 });
  assert.deepEqual(loadLog(mem({ [LOG_KEY]: JSON.stringify({ ...old, weights: { bad: 68, '2026-12-29': '68.46', '2026-12-28': 301 } }) })).weights, { '2026-12-29': 68.5 });
});

test('饮食操作和存储往返保留体重', () => {
  let log = setDayWeight(emptyLog(), '2026-12-29', 68).log;
  const added = addLogEntry(log, '2026-12-28', food('餐食', 200, 10), 'lunch');
  log = changeServings(added.log, '2026-12-28', added.entry.id, 0.5);
  log = repeatPreviousDay(log, '2026-12-29').log;
  log = checkInFromWeeklyDay(log, { meals: { dinner: food('晚餐', 300, 20, { id: 'meal' }) } }, '2026-12-29').log;
  log = checkInFromPlan(log, createEmptyPlan('2026-12-29'), '2026-12-29').log;
  log = removeLogEntry(log, '2026-12-28', added.entry.id);
  const storage = mem(); saveLog(storage, log);
  assert.deepEqual(loadLog(storage).weights, { '2026-12-29': 68 });
});

test('体重趋势按窗口统计体重和有记录日的饮食', () => {
  const storage = mem({ [TARGET_STORAGE_KEY]: '1600' });
  let log = emptyLog();
  let t = buildWeightTrend(storage, log, '2026-12-29', 7);
  assert.deepEqual([t.points.length, t.change, t.avgCalories, t.loggedDays, t.metDays], [0, null, null, 0, 0]);
  log = setDayWeight(log, '2026-12-29', 68.3).log;
  t = buildWeightTrend(storage, log, '2026-12-29', 7);
  assert.deepEqual([t.points.length, t.change], [1, null]);
  log = setDayWeight(log, '2026-12-23', 69).log;
  log = setDayWeight(log, '2026-12-05', 70).log;
  log = addLogEntry(log, '2026-12-29', food('达标餐', 1500, 130), 'lunch').log;
  log = addLogEntry(log, '2026-12-25', food('餐食', 1000, 20), 'lunch').log;
  log = addLogEntry(log, '2026-12-05', food('餐食', 500, 10), 'lunch').log;
  t = buildWeightTrend(storage, log, '2026-12-29', 7);
  assert.deepEqual([t.startWeight, t.latestWeight, t.changeText, t.avgCalories, t.loggedDays, t.metDays], [69, 68.3, '-0.7 kg', 1250, 2, 1]);
  t = buildWeightTrend(storage, log, '2026-12-29', 30);
  assert.deepEqual([t.points.length, t.startWeight, t.changeText, t.avgCalories, t.loggedDays, t.metDays], [3, 70, '-1.7 kg', 1000, 3, 1]);
});
