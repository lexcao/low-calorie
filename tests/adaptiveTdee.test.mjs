import test from 'node:test';
import assert from 'node:assert/strict';
import { linearSlope, calibrationWindow, estimateMaintenance, loadExcludedDates, saveExcludedDates, toggleExcludedDate, applyCalibration, undoCalibration, loadUndo, currentTarget, EXCLUDED_KEY } from '../src/helper/adaptiveTdee.mjs';
import { shiftDateKey } from '../src/helper/dates.mjs';
import { syncTargets, PROFILE_KEY } from '../src/helper/targets.mjs';
import { exportLog, validateImport, LOG_KEY } from '../src/helper/log.mjs';
import { loadPlanFromStorage, TARGET_STORAGE_KEY, STORAGE_KEY_PREFIX } from '../src/helper/planner.mjs';
import { WEEKLY_KEY, deserializeWeekly } from '../src/helper/weekly.mjs';

const today = '2027-01-02';
const day = (n) => shiftDateKey(today, n);
const entry = (kcal) => ({ id: 'e' + Math.random().toString(36).slice(2), slot: 'lunch', name: '测试餐', portion: '1份', calories: kcal, protein: 20, carbs: 30, fat: 10, servings: 1, source: 'custom' });
const adult = { height: 170, weight: 70, age: 30, sex: 'female', activity: 'light', speed: 'standard' };

// 最近 21 天截至昨天：day(-21)..day(-1)。weightFn(i) 以 i 为距窗口起点的天数。
function makeLog({ kcal = 1900, weightFn = () => 70, foodSkip = [], weightSkip = [], todayFood = null, todayWeight = null } = {}) {
  const days = {}, weights = {};
  for (let i = 0; i < 21; i++) {
    const k = day(-21 + i);
    if (!foodSkip.includes(i)) days[k] = [entry(typeof kcal === 'function' ? kcal(i) : kcal)];
    if (!weightSkip.includes(i)) weights[k] = Math.round(weightFn(i) * 100) / 100;
  }
  if (todayFood !== null) days[today] = [entry(todayFood)];
  if (todayWeight !== null) weights[today] = todayWeight;
  return { version: 1, days, weights };
}

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, _m: m };
}

test('窗口为截至昨天的最近 21 / 28 天，不含今天', () => {
  const w = calibrationWindow(today, 21);
  assert.equal(w.length, 21);
  assert.equal(w[0], day(-21));
  assert.equal(w[20], day(-1));
  assert.ok(!w.includes(today));
  const w28 = calibrationWindow(today, 28);
  assert.equal(w28.length, 28);
  assert.equal(w28[0], day(-28));
  assert.equal(calibrationWindow(today, 99).length, 21);
});

test('线性回归斜率', () => {
  assert.equal(linearSlope([{ x: 0, y: 70 }, { x: 1, y: 69.9 }, { x: 2, y: 69.8 }]).toFixed(6), (-0.1).toFixed(6));
  assert.equal(linearSlope([{ x: 0, y: 70 }]), null);
  assert.equal(linearSlope([{ x: 3, y: 70 }, { x: 3, y: 71 }]), null);
});

test('体重不变 → 维持热量 = 平均摄入 1900', () => {
  const r = estimateMaintenance(makeLog(), { todayKey: today, profile: adult });
  assert.equal(r.sufficient, true);
  assert.equal(r.slopeKgPerDay, 0);
  assert.equal(r.maintenanceKcal, 1900);
});

test('每天下降 0.1 kg → 估算 2670', () => {
  const r = estimateMaintenance(makeLog({ weightFn: (i) => 72 - 0.1 * i }), { todayKey: today, profile: adult });
  assert.ok(Math.abs(r.slopeKgPerDay + 0.1) < 1e-9);
  assert.equal(r.maintenanceKcal, 2670);
});

test('体重上升 → 估算低于平均摄入', () => {
  const r = estimateMaintenance(makeLog({ weightFn: (i) => 70 + 0.05 * i }), { todayKey: today, profile: adult });
  assert.ok(r.slopeKgPerDay > 0);
  assert.ok(r.maintenanceKcal < 1900);
  assert.equal(r.maintenanceKcal, 1515);
});

test('空白日不按 0 kcal 计算', () => {
  const r = estimateMaintenance(makeLog({ foodSkip: [3, 7, 12] }), { todayKey: today, profile: adult });
  assert.equal(r.counts.foodDays, 18);
  assert.equal(r.avgLoggedKcal, 1900);
  assert.equal(r.maintenanceKcal, 1900);
});

test('当天未结束的记录不计入', () => {
  const base = estimateMaintenance(makeLog(), { todayKey: today, profile: adult });
  const r = estimateMaintenance(makeLog({ todayFood: 200, todayWeight: 60 }), { todayKey: today, profile: adult });
  assert.equal(r.todayExcluded, true);
  assert.equal(r.counts.foodDays, base.counts.foodDays);
  assert.equal(r.counts.weights, base.counts.weights);
  assert.equal(r.maintenanceKcal, base.maintenanceKcal);
});

test('手动排除漏记日后重算，并独立存储', () => {
  const log = makeLog({ kcal: (i) => (i === 5 ? 600 : 1900) });
  const before = estimateMaintenance(log, { todayKey: today, profile: adult });
  assert.ok(before.avgLoggedKcal < 1900);
  const after = estimateMaintenance(log, { todayKey: today, profile: adult, excluded: [day(-21 + 5)] });
  assert.equal(after.counts.foodDays, 20);
  assert.equal(after.counts.excludedDays, 1);
  assert.equal(after.avgLoggedKcal, 1900);
  assert.equal(after.maintenanceKcal, 1900);

  const s = memStorage({ [LOG_KEY]: JSON.stringify(log) });
  const list = toggleExcludedDate(loadExcludedDates(s), day(-16));
  assert.deepEqual(list, [day(-16)]);
  assert.equal(saveExcludedDates(s, list), true);
  assert.deepEqual(loadExcludedDates(s), [day(-16)]);
  assert.deepEqual(toggleExcludedDate(list, day(-16)), []);
  assert.equal(s.getItem(LOG_KEY), JSON.stringify(log));
  // 存储损坏或不可用时优雅降级
  assert.deepEqual(loadExcludedDates(memStorage({ [EXCLUDED_KEY]: '{bad' })), []);
  assert.deepEqual(loadExcludedDates({ getItem() { throw Error('denied'); } }), []);
  assert.equal(saveExcludedDates({ setItem() { throw Error('denied'); } }, list), false);
});

test('排除日期不影响打卡 JSON 导出导入', () => {
  const log = makeLog();
  const text = exportLog(log);
  const parsed = JSON.parse(text);
  assert.equal(parsed.excluded, undefined);
  assert.equal(validateImport(text).ok, true);
});

test('数据不足：分别提示还差哪一项', () => {
  const few = estimateMaintenance(makeLog({ foodSkip: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] }), { todayKey: today, profile: adult });
  assert.equal(few.sufficient, false);
  assert.equal(few.maintenanceKcal, null);
  assert.equal(few.suggestion, null);
  assert.ok(few.missing.some(m => m.key === 'food' && m.text.startsWith('还差 3 个饮食记录日')));

  const w = estimateMaintenance(makeLog({ weightSkip: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] }), { todayKey: today, profile: adult });
  assert.equal(w.sufficient, false);
  assert.ok(w.missing.some(m => m.key === 'weight' && m.text.startsWith('还差 3 次体重记录')));

  // 只有最近 8 天有记录：跨度不足
  const short = { version: 1, days: {}, weights: {} };
  for (let i = 1; i <= 8; i++) { short.days[day(-i)] = [entry(1800)]; short.weights[day(-i)] = 70; }
  const s = estimateMaintenance(short, { todayKey: today, profile: adult });
  assert.equal(s.sufficient, false);
  assert.ok(s.missing.some(m => m.key === 'span'));
  assert.ok(s.missing.some(m => m.key === 'weightSpan'));

  const empty = estimateMaintenance({ version: 1, days: {}, weights: {} }, { todayKey: today });
  assert.equal(empty.sufficient, false);
  assert.equal(empty.missing.length, 4);
});

test('排除后饮食记录日跌破门槛则回到数据不足', () => {
  const log = makeLog({ foodSkip: [0, 1, 2, 3, 4, 5, 6, 7, 8] }); // 12 天
  assert.equal(estimateMaintenance(log, { todayKey: today, profile: adult }).sufficient, true);
  const r = estimateMaintenance(log, { todayKey: today, profile: adult, excluded: [day(-12), day(-11), day(-10)] });
  assert.equal(r.sufficient, false);
  assert.ok(r.missing.some(m => m.key === 'food'));
});

test('目标建议沿用减脂档位', () => {
  const adult = { height: 150, weight: 45, age: 40, sex: 'female', activity: 'light', speed: 'standard' };
  const std = estimateMaintenance(makeLog(), { todayKey: today, profile: adult });
  assert.equal(std.suggestion.deficit, 550);
  assert.equal(std.suggestion.target, 1350);
  const gentle = estimateMaintenance(makeLog(), { todayKey: today, profile: { ...adult, speed: 'gentle' } });
  assert.equal(gentle.suggestion.target, 1625);
  const fast = estimateMaintenance(makeLog(), { todayKey: today, profile: { ...adult, speed: 'fast' } });
  assert.equal(fast.suggestion.raw, 1075);
  assert.equal(fast.suggestion.target, 1200); // 低于 1200 安全下限，按下限
});

test('安全下限约束', () => {
  // 基础代谢约 1450，建议 1450-550=900 低于下限 → 按下限
  const r = estimateMaintenance(makeLog({ kcal: 1500 }), { todayKey: today, profile: adult });
  assert.equal(r.maintenanceKcal, 1500);
  assert.ok(r.suggestion.floor > 1200 - 1);
  assert.equal(r.suggestion.target, r.suggestion.floor);
  assert.ok(r.suggestion.notes.some(n => n.includes('安全下限')));
  assert.ok(r.suggestion.target >= 800 && r.suggestion.target <= 4000);
});

test('异常估算与未成年人不允许套用', () => {
  const low = estimateMaintenance(makeLog({ kcal: 1000, weightFn: (i) => 70 + 0.02 * i }), { todayKey: today, profile: adult });
  assert.ok(low.maintenanceKcal < 900);
  assert.equal(low.abnormal, true);
  assert.equal(low.suggestion.canApply, false);
  assert.ok(low.suggestion.blockedReason.includes('数据波动较大，暂不建议自动套用'));

  const high = estimateMaintenance(makeLog({ kcal: 3000, weightFn: (i) => 72 - 0.25 * i }), { todayKey: today, profile: adult });
  assert.ok(high.maintenanceKcal > 4500);
  assert.equal(high.suggestion.canApply, false);

  const steep = estimateMaintenance(makeLog({ kcal: 1900, weightFn: (i) => 80 - 0.35 * i }), { todayKey: today, profile: adult });
  assert.equal(steep.abnormal, true);
  assert.equal(steep.suggestion.canApply, false);

  const minor = estimateMaintenance(makeLog(), { todayKey: today, profile: { ...adult, age: 16 } });
  assert.equal(minor.sufficient, true);
  assert.equal(minor.suggestion.canApply, false);
  assert.ok(minor.suggestion.blockedReason.includes('未满 18 岁'));
});

test('套用与撤销：今日搭配、一周餐单与同步值恢复原状', () => {
  const s = memStorage();
  syncTargets(s, 1600, true, today);
  s.setItem(WEEKLY_KEY, JSON.stringify({ ...deserializeWeekly(s.getItem(WEEKLY_KEY), 1500), target: 1700 }));
  const planBefore = loadPlanFromStorage(s, today).calorieTarget;
  const weeklyBefore = deserializeWeekly(s.getItem(WEEKLY_KEY), 1500).target;
  const rawBefore = { plan: s.getItem(STORAGE_KEY_PREFIX + today), target: s.getItem(TARGET_STORAGE_KEY), weekly: s.getItem(WEEKLY_KEY) };

  const r = applyCalibration(s, 1350, today);
  assert.equal(r.ok, true);
  assert.equal(loadPlanFromStorage(s, today).calorieTarget, 1350);
  assert.equal(deserializeWeekly(s.getItem(WEEKLY_KEY), 1500).target, 1350);
  assert.equal(currentTarget(s, today), 1350);
  assert.ok(loadUndo(s));

  const u = undoCalibration(s, today);
  assert.equal(u.ok, true);
  assert.equal(loadPlanFromStorage(s, today).calorieTarget, planBefore);
  assert.equal(deserializeWeekly(s.getItem(WEEKLY_KEY), 1500).target, weeklyBefore);
  assert.equal(s.getItem(STORAGE_KEY_PREFIX + today), rawBefore.plan);
  assert.equal(s.getItem(TARGET_STORAGE_KEY), rawBefore.target);
  assert.equal(s.getItem(WEEKLY_KEY), rawBefore.weekly);
  assert.equal(loadUndo(s), null);
  assert.equal(undoCalibration(s, today).ok, false);
});

test('估算本身不会修改任何目标', () => {
  const s = memStorage();
  syncTargets(s, 1600, true, today);
  const snap = JSON.stringify([...s._m.entries()]);
  estimateMaintenance(makeLog(), { todayKey: today, profile: adult });
  assert.equal(JSON.stringify([...s._m.entries()]), snap);
  assert.equal(PROFILE_KEY, 'sancan_body_profile_v1');
});
