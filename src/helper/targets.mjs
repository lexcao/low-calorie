import { clampCalorieTarget, getMacroTargets, loadPlanFromStorage, savePlanToStorage, setCalorieTarget, formatDateKey, MIN_CALORIE_TARGET, MAX_CALORIE_TARGET, TARGET_STORAGE_KEY } from './planner.mjs';
import { WEEKLY_KEY, createWeekly, deserializeWeekly, serializeWeekly } from './weekly.mjs';
export const PROFILE_KEY = 'sancan_body_profile_v1';
export const SYNC_KEY = 'sancan_target_sync_v1';
export const ACTIVITIES = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725, extreme: 1.9 };
export const DEFICITS = { gentle: 275, standard: 550, fast: 825 };
export const SAFETY_FLOOR_KCAL = 1200;
export function basalMetabolicRate(profile) {
  for (const [key, min, max] of [['height', 50, 250], ['weight', 20, 300], ['age', 10, 100]]) {
    const raw = profile?.[key], n = Number(raw);
    if (raw === '' || raw == null || !Number.isFinite(n) || n < min || n > max) return null;
  }
  if (!['male', 'female'].includes(profile?.sex)) return null;
  return 10 * Number(profile.weight) + 6.25 * Number(profile.height) - 5 * Number(profile.age) + (profile.sex === 'male' ? 5 : -161);
}
export function safetyFloorKcal(profile) {
  const bmr = basalMetabolicRate(profile);
  return bmr === null ? SAFETY_FLOOR_KCAL : Math.max(SAFETY_FLOOR_KCAL, Math.round(bmr));
}
export function calculateTargets(profile) {
  const errors = {};
  for (const [key, label, min, max] of [['height','身高',50,250],['weight','体重',20,300],['age','年龄',10,100]]) { const raw = profile?.[key]; const n = Number(raw); if (raw === '' || raw == null || !Number.isFinite(n) || n < min || n > max) errors[key] = `请输入 ${min}–${max} 的${label}`; }
  if (!['male','female'].includes(profile?.sex)) errors.sex = '请选择性别';
  if (!(profile?.activity in ACTIVITIES)) errors.activity = '请选择活动量';
  if (!(profile?.speed in DEFICITS)) errors.speed = '请选择减脂速度';
  if (Object.keys(errors).length) return { ok: false, errors };
  const bmr = basalMetabolicRate(profile);
  const tdee = bmr * ACTIVITIES[profile.activity], target = Math.round(tdee - DEFICITS[profile.speed]), clamped = clampCalorieTarget(target), warnings = [];
  if (target < MIN_CALORIE_TARGET || target > MAX_CALORIE_TARGET) warnings.push(`算出的减脂目标 ${target} kcal ${target < MIN_CALORIE_TARGET ? '低于本站预算下限 800' : '高于本站预算上限 4000'} kcal，同步时将按 ${clamped} kcal 计。`);
  if (target < bmr) warnings.push('减脂目标低于基础代谢，建议咨询专业人士。');
  const rawMacros = target > 0 ? { protein: Math.round(target * .30 / 4), carbs: Math.round(target * .45 / 4), fat: Math.round(target * .25 / 9) } : null;
  return { ok: true, bmr, tdee, target, clamped, rawMacros, macros: getMacroTargets(clamped), warnings };
}
export function loadProfile(storage) { try { const p = JSON.parse(storage.getItem(PROFILE_KEY)); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; } catch { return {}; } }
export function saveProfile(storage, profile) { try { storage.setItem(PROFILE_KEY, JSON.stringify(profile)); return true; } catch { return false; } }
export function syncTargets(storage, target, confirmed = false, date = formatDateKey()) {
  const next = clampCalorieTarget(target), plan = loadPlanFromStorage(storage, date);
  const weekly = deserializeWeekly(storage.getItem(WEEKLY_KEY), storage.getItem(TARGET_STORAGE_KEY) || 1500);
  const before = { plan: plan.calorieTarget, weekly: weekly.target };
  if (!confirmed && (before.plan !== next || before.weekly !== next)) return { needsConfirm: true, before, target: next, macros: getMacroTargets(next) };
  try { if (!savePlanToStorage(storage, setCalorieTarget(plan, next))) throw Error(); storage.setItem(WEEKLY_KEY, serializeWeekly({ ...weekly, target: next })); storage.setItem(SYNC_KEY, String(next)); return { ok: true, before, target: next, macros: getMacroTargets(next) }; } catch { return { ok: false, error: '保存失败，请检查浏览器存储设置。' }; }
}

export function loadSyncedTarget(storage) { try { const raw = storage.getItem(SYNC_KEY); const value = Number(raw); return raw !== null && Number.isInteger(value) && value >= MIN_CALORIE_TARGET && value <= MAX_CALORIE_TARGET ? value : null; } catch { return null; } }
