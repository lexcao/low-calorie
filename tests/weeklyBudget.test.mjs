import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekDays, loadBanks, setBank, computeWeeklyBudget, dayLinkText, WEEKLY_BUDGET_KEY } from '../src/helper/weeklyBudget.mjs';
import { basalMetabolicRate, safetyFloorKcal, calculateTargets } from '../src/helper/targets.mjs';
import { TARGET_STORAGE_KEY } from '../src/helper/planner.mjs';
const storage = () => { const data = new Map(); return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }; };
const todayKey = '2026-12-31';
const entry = calories => [{ calories, servings: 1 }];
const calc = (extra = {}) => computeWeeklyBudget({ log: { days: {} }, storage: storage(), todayKey, ...extra });
test('自然周跨年及周日归属', () => {
  assert.deepEqual(weekDays(todayKey), ['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
  assert.deepEqual(weekDays('2027-01-03'), weekDays(todayKey));
  assert.equal(weekDays('2027-01-04')[0], '2027-01-04');
});
test('默认目标、无记录、过去和未来周', () => {
  const r = calc({ todayKey: '2026-12-28' });
  assert.equal(r.weeklyBudget, 10500); assert.equal(r.suggestedDaily, 1500); assert.equal(r.hasRecords, false); assert.equal(r.usingDefaultTarget, true);
  assert.equal(calc({ anchorKey: '2026-12-20' }).remainingDays, 0);
  assert.equal(calc({ anchorKey: '2027-01-04' }).remainingDays, 7);
});
test('过去超标平摊并叠加预存', () => {
  const log = { days: { '2026-12-28': entry(2100), '2026-12-29': entry(1500), '2026-12-30': entry(1500) } };
  const r = calc({ log, banks: { '2027-01-02': 500 } });
  assert.equal(r.suggestedDaily, 1133 < 1200 ? 1200 : 1133);
  assert.equal(r.days[5].suggested, 2000); assert.equal(r.hitFloor, true);
  assert.match(dayLinkText(r, todayKey), /周六已预留 \+500/);
  const noBank = calc({ log }); assert.equal(noBank.suggestedDaily, 1350);
});
test('预存分配守恒，周日只剩一天', () => {
  for (const amount of [300, 500, 800]) {
    const r = calc({ todayKey: '2026-12-28', banks: { '2027-01-02': amount } });
    assert.equal(r.days[5].suggested, 1500 + amount);
    assert.ok(Math.abs(r.days.reduce((sum, d) => sum + d.suggested, 0) - r.weeklyBudget) <= 3);
  }
  const sunday = calc({ todayKey: '2027-01-03', banks: { '2027-01-03': 500 }, log: { days: Object.fromEntries(weekDays(todayKey).slice(0,6).map(d => [d, entry(1500)])) } });
  assert.equal(sunday.remainingDays, 1); assert.equal(sunday.todaySuggestion, 1500);
});
test('安全下限与基础代谢一致', () => {
  const profile = { height: 180, weight: 80, age: 30, sex: 'male', activity: 'light', speed: 'gentle' };
  assert.equal(basalMetabolicRate(profile), calculateTargets(profile).bmr);
  assert.equal(safetyFloorKcal(profile), Math.max(1200, Math.round(calculateTargets(profile).bmr)));
  assert.equal(safetyFloorKcal({}), 1200);
  const r = calc({ profile, log: { days: { '2026-12-28': entry(6000) } } });
  assert.equal(r.suggestedDaily, safetyFloorKcal(profile)); assert.equal(r.hitFloor, true);
});
test('预存读写、清除及损坏数据容错', () => {
  const s = storage();
  for (const amount of [300, 500, 800]) { assert.equal(setBank(s, todayKey, amount), true); assert.equal(loadBanks(s)[todayKey], amount); }
  assert.equal(setBank(s, '2027-01-04', 300), true);
  assert.equal(setBank(s, todayKey, 400), false); assert.equal(loadBanks(s)[todayKey], 800);
  assert.equal(setBank(s, todayKey, 'clear'), true); assert.deepEqual(loadBanks(s), { '2027-01-04': 300 });
  s.setItem(WEEKLY_BUDGET_KEY, '{'); assert.deepEqual(loadBanks(s), {});
  s.setItem(WEEKLY_BUDGET_KEY, JSON.stringify({ version: 1, banks: { '2026-02-30': 300, [todayKey]: 500, '2027-01-01': '300' } })); assert.deepEqual(loadBanks(s), { [todayKey]: 500 });
  s.setItem(TARGET_STORAGE_KEY, '1800'); assert.equal(calc({ storage: s }).usingDefaultTarget, false);
});

test('过去没打卡的日子不把额度顺延到剩余天', () => {
  const r = calc();
  assert.equal(r.suggestedDaily, 1500); assert.equal(r.todaySuggestion, 1500);
  assert.equal(dayLinkText(r, todayKey), '');
  const partial = calc({ log: { days: { '2026-12-29': entry(2300) } } });
  assert.equal(partial.suggestedDaily, 1300);
  const banked = calc({ banks: { '2027-01-02': 500 } });
  assert.equal(banked.suggestedDaily, 1333); assert.equal(banked.days[5].suggested, 2000);
});
