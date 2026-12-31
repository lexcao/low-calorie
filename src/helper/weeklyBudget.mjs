import { isDateKey, shiftDateKey } from './dates.mjs';
import { dayEntries, summarizeEntries, resolveTarget, weekdayLabel } from './log.mjs';
import { DEFAULT_CALORIE_TARGET } from './planner.mjs';
import { safetyFloorKcal } from './targets.mjs';

export const WEEKLY_BUDGET_KEY = 'sancan_weekly_budget_v1';
export const FEAST_AMOUNTS = [300, 500, 800];
export function weekDays(dateKey) {
  if (!isDateKey(dateKey)) return [];
  const [y, m, d] = dateKey.split('-').map(Number);
  const offset = (new Date(y, m - 1, d).getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => shiftDateKey(dateKey, i - offset));
}
function cleanBanks(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([date, amount]) => isDateKey(date) && FEAST_AMOUNTS.includes(amount)));
}
export function loadBanks(storage) {
  try {
    const data = JSON.parse(storage.getItem(WEEKLY_BUDGET_KEY));
    return data && typeof data === 'object' && !Array.isArray(data) && data.version === 1 ? cleanBanks(data.banks) : {};
  } catch { return {}; }
}
export function setBank(storage, dateKey, amount) {
  if (!isDateKey(dateKey) || !(FEAST_AMOUNTS.includes(amount) || amount === null || amount === 0 || amount === 'clear')) return false;
  const banks = loadBanks(storage);
  if (FEAST_AMOUNTS.includes(amount)) banks[dateKey] = amount; else delete banks[dateKey];
  try { storage.setItem(WEEKLY_BUDGET_KEY, JSON.stringify({ version: 1, banks })); return true; } catch { return false; }
}
export function computeWeeklyBudget({ log, storage, todayKey, banks, profile, anchorKey = todayKey }) {
  const saved = banks === undefined ? loadBanks(storage) : cleanBanks(banks);
  let usingDefaultTarget = false;
  const days = weekDays(anchorKey).map(dateKey => {
    const target = resolveTarget(storage, dateKey, todayKey);
    if (!target.hasTarget) usingDefaultTarget = true;
    const entries = dayEntries(log, dateKey);
    return { dateKey, weekday: weekdayLabel(dateKey), base: target.calories ?? DEFAULT_CALORIE_TARGET, bank: saved[dateKey] || 0, logged: entries.length > 0, actual: summarizeEntries(entries).calories, isPast: dateKey < todayKey, isToday: dateKey === todayKey, suggested: null };
  });
  const weeklyBudget = days.reduce((sum, d) => sum + d.base, 0);
  const consumed = days.reduce((sum, d) => sum + d.actual, 0);
  const flexible = days.filter(d => !d.isPast), normal = flexible.filter(d => !d.bank), feast = flexible.filter(d => d.bank);
  // 过去没打卡的日子按当天基准目标计，避免把没记录当成没吃、把额度虚增到后面几天。
  const pool = weeklyBudget - days.filter(d => d.isPast).reduce((sum, d) => sum + (d.logged ? d.actual : d.base), 0);
  const ordinary = normal.length ? (pool - feast.reduce((sum, d) => sum + d.base + d.bank, 0)) / normal.length : null;
  const floorKcal = safetyFloorKcal(profile);
  let hitFloor = false;
  for (const d of flexible) {
    const raw = normal.length ? (d.bank ? d.base + d.bank : ordinary) : pool / flexible.length;
    if (raw < floorKcal) hitFloor = true;
    d.suggested = Math.round(Math.max(floorKcal, raw));
  }
  const representative = normal[0] || flexible[0];
  const today = days.find(d => d.isToday);
  return { weekDays: days.map(d => d.dateKey), weeklyBudget, consumed, remaining: weeklyBudget - consumed, remainingDays: flexible.length, suggestedDaily: representative?.suggested ?? null, floorKcal, hitFloor, usingDefaultTarget, hasRecords: days.some(d => d.logged), days, todaySuggestion: today?.suggested ?? null, todayBase: today?.base ?? null };
}
export function dayLinkText(result, todayKey) {
  if (result.todaySuggestion === null) return '';
  const feast = result.days.filter(d => !d.isPast && d.bank);
  if (result.todaySuggestion === result.todayBase && !feast.length) return '';
  const details = feast.map(d => `${d.dateKey === todayKey ? '今天' : d.weekday}已预留 +${d.bank} kcal`).join('、');
  return `本周预算联动：今日建议约 ${result.todaySuggestion} kcal${details ? '（' + details + '）' : ''}${result.hitFloor ? '，已按安全下限托底' : ''}`;
}
