import { breakfast, carbohydrate, cooking, fruit, meat, vegetable } from "./data.mjs";

export const STORAGE_KEY_PREFIX = "sancan_daily_plan_v1:";
export const TARGET_STORAGE_KEY = "sancan_calorie_target_v1";

export const DEFAULT_CALORIE_TARGET = 1500;
export const MIN_CALORIE_TARGET = 800;
export const MAX_CALORIE_TARGET = 4000;
export const CALORIE_PRESETS = [1300, 1500, 1800, 2000];

export const MEAL_SLOTS = [
  { id: "breakfast", label: "早餐" },
  { id: "lunch", label: "午餐" },
  { id: "dinner", label: "晚餐" },
  { id: "snack", label: "加餐" },
];

export const FOOD_CATEGORIES = [
  { id: "sancan", label: "三餐签食材" },
  { id: "takeout", label: "常见外食" },
  { id: "home", label: "家常菜" },
];

// Nutrition reference for every ingredient in src/helper/data.mjs (per standard serving).
const SANCAN_NUTRITION = {
  // breakfast & carbohydrate
  玉米: { portion: "1根 (150g)", calories: 168, protein: 6.0, carbs: 34.2, fat: 1.8, defaultSlot: "breakfast" },
  鸡蛋: { portion: "1个 (50g)", calories: 72, protein: 6.3, carbs: 0.6, fat: 4.8, defaultSlot: "breakfast" },
  燕麦: { portion: "40g 干重", calories: 150, protein: 5.4, carbs: 26.8, fat: 2.8, defaultSlot: "breakfast" },
  吐司: { portion: "1片全麦 (40g)", calories: 102, protein: 4.2, carbs: 18.6, fat: 1.4, defaultSlot: "breakfast" },
  土豆: { portion: "150g 熟", calories: 120, protein: 3.0, carbs: 26.5, fat: 0.2, defaultSlot: "lunch" },
  红薯: { portion: "150g 蒸", calories: 135, protein: 2.1, carbs: 31.2, fat: 0.2, defaultSlot: "lunch" },
  麦片: { portion: "40g 冲泡", calories: 148, protein: 4.8, carbs: 27.6, fat: 2.2, defaultSlot: "breakfast" },
  紫薯: { portion: "150g 蒸", calories: 128, protein: 2.4, carbs: 29.4, fat: 0.2, defaultSlot: "lunch" },
  意面: { portion: "70g 干重", calories: 248, protein: 8.8, carbs: 50.4, fat: 1.1, defaultSlot: "lunch" },
  // meat
  鸡胸肉: { portion: "150g 熟", calories: 198, protein: 36.8, carbs: 0.0, fat: 4.2, defaultSlot: "lunch" },
  鸡腿肉: { portion: "150g 去皮", calories: 235, protein: 31.2, carbs: 0.0, fat: 11.4, defaultSlot: "lunch" },
  牛排: { portion: "150g 瘦牛排", calories: 258, protein: 33.5, carbs: 0.0, fat: 12.8, defaultSlot: "dinner" },
  金枪鱼: { portion: "100g 水浸", calories: 116, protein: 25.5, carbs: 0.0, fat: 0.8, defaultSlot: "lunch" },
  三文鱼: { portion: "100g 熟", calories: 206, protein: 22.1, carbs: 0.0, fat: 12.4, defaultSlot: "dinner" },
  虾: { portion: "100g 虾仁", calories: 99, protein: 20.9, carbs: 0.2, fat: 1.1, defaultSlot: "dinner" },
  // vegetable
  黄瓜: { portion: "150g", calories: 24, protein: 1.1, carbs: 4.4, fat: 0.2, defaultSlot: "lunch" },
  彩椒: { portion: "120g", calories: 34, protein: 1.2, carbs: 7.2, fat: 0.3, defaultSlot: "lunch" },
  胡萝卜: { portion: "120g", calories: 48, protein: 1.1, carbs: 10.8, fat: 0.2, defaultSlot: "lunch" },
  香菇: { portion: "100g 鲜", calories: 26, protein: 2.2, carbs: 5.2, fat: 0.3, defaultSlot: "dinner" },
  花椰菜: { portion: "150g", calories: 40, protein: 3.1, carbs: 7.5, fat: 0.4, defaultSlot: "lunch" },
  秋葵: { portion: "120g", calories: 39, protein: 2.3, carbs: 8.4, fat: 0.2, defaultSlot: "dinner" },
  甘蓝: { portion: "150g", calories: 38, protein: 2.1, carbs: 8.2, fat: 0.2, defaultSlot: "lunch" },
  // fruit
  圣女果: { portion: "100g", calories: 22, protein: 0.9, carbs: 4.6, fat: 0.2, defaultSlot: "snack" },
  香蕉: { portion: "1根 (100g)", calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, defaultSlot: "snack" },
  苹果: { portion: "1个 (180g)", calories: 94, protein: 0.5, carbs: 24.8, fat: 0.3, defaultSlot: "snack" },
  西柚: { portion: "半个 (150g)", calories: 50, protein: 1.1, carbs: 12.2, fat: 0.2, defaultSlot: "snack" },
  牛油果: { portion: "半个 (70g)", calories: 112, protein: 1.4, carbs: 6.0, fat: 10.3, defaultSlot: "snack" },
  火龙果: { portion: "150g", calories: 82, protein: 1.7, carbs: 19.5, fat: 0.3, defaultSlot: "snack" },
};

export const COOKING_OIL_EXTRA = {
  煮: { calories: 0, fat: 0 },
  烤: { calories: 25, fat: 2.8 },
  煎: { calories: 45, fat: 5.0 },
  炒: { calories: 55, fat: 6.1 },
};

const uniqueSancanNames = Array.from(
  new Set([...breakfast, ...meat, ...vegetable, ...carbohydrate, ...fruit])
);

const SANCAN_LIBRARY = uniqueSancanNames
  .filter((name) => Boolean(SANCAN_NUTRITION[name]))
  .map((name, idx) => ({
    id: `sancan-${idx + 1}`,
    name,
    category: "sancan",
    ...SANCAN_NUTRITION[name],
  }));

const TAKEOUT_LIBRARY = [
  { id: "takeout-1", name: "无糖美式咖啡", category: "takeout", portion: "1杯 (350ml)", calories: 12, protein: 0.3, carbs: 2.0, fat: 0.0, defaultSlot: "breakfast" },
  { id: "takeout-2", name: "无糖豆浆", category: "takeout", portion: "1杯 (300ml)", calories: 96, protein: 9.0, carbs: 5.4, fat: 4.2, defaultSlot: "breakfast" },
  { id: "takeout-3", name: "鲜肉大包", category: "takeout", portion: "1个 (100g)", calories: 230, protein: 8.5, carbs: 32.0, fat: 7.4, defaultSlot: "breakfast" },
  { id: "takeout-4", name: "便利店金枪鱼饭团", category: "takeout", portion: "1个 (110g)", calories: 205, protein: 6.2, carbs: 36.5, fat: 3.6, defaultSlot: "breakfast" },
  { id: "takeout-5", name: "鸡胸肉轻食沙拉", category: "takeout", portion: "1份 (少油醋汁)", calories: 340, protein: 32.0, carbs: 24.0, fat: 11.5, defaultSlot: "lunch" },
  { id: "takeout-6", name: "荞麦面鸡肉便当", category: "takeout", portion: "1份", calories: 430, protein: 31.0, carbs: 54.0, fat: 9.2, defaultSlot: "lunch" },
  { id: "takeout-7", name: "清汤牛肉面", category: "takeout", portion: "1碗 (少油)", calories: 485, protein: 24.0, carbs: 68.0, fat: 12.0, defaultSlot: "lunch" },
  { id: "takeout-8", name: "去皮卤鸡腿", category: "takeout", portion: "1只 (140g)", calories: 225, protein: 29.5, carbs: 2.0, fat: 10.6, defaultSlot: "dinner" },
  { id: "takeout-9", name: "无糖希腊酸奶", category: "takeout", portion: "1杯 (150g)", calories: 108, protein: 12.0, carbs: 6.5, fat: 3.6, defaultSlot: "snack" },
  { id: "takeout-10", name: "原味混合坚果", category: "takeout", portion: "1小包 (25g)", calories: 152, protein: 4.5, carbs: 5.2, fat: 13.0, defaultSlot: "snack" },
];

const HOME_LIBRARY = [
  { id: "home-1", name: "杂粮饭", category: "home", portion: "1小碗 (150g)", calories: 175, protein: 4.2, carbs: 37.5, fat: 0.8, defaultSlot: "lunch" },
  { id: "home-2", name: "白米饭", category: "home", portion: "1小碗 (150g)", calories: 174, protein: 3.9, carbs: 38.4, fat: 0.4, defaultSlot: "lunch" },
  { id: "home-3", name: "番茄炒蛋", category: "home", portion: "1份 (少油)", calories: 195, protein: 11.2, carbs: 10.8, fat: 12.0, defaultSlot: "lunch" },
  { id: "home-4", name: "清炒西兰花", category: "home", portion: "1盘 (150g)", calories: 88, protein: 4.5, carbs: 8.6, fat: 4.2, defaultSlot: "lunch" },
  { id: "home-5", name: "清蒸鲈鱼", category: "home", portion: "150g 可食部", calories: 168, protein: 29.4, carbs: 0.0, fat: 5.1, defaultSlot: "dinner" },
  { id: "home-6", name: "蒜蓉油麦菜", category: "home", portion: "1盘 (150g)", calories: 76, protein: 2.2, carbs: 5.4, fat: 5.0, defaultSlot: "dinner" },
  { id: "home-7", name: "香煎嫩豆腐", category: "home", portion: "150g", calories: 145, protein: 12.6, carbs: 4.2, fat: 8.6, defaultSlot: "dinner" },
  { id: "home-8", name: "凉拌黄瓜木耳", category: "home", portion: "1份 (150g)", calories: 58, protein: 1.8, carbs: 7.4, fat: 2.4, defaultSlot: "dinner" },
  { id: "home-9", name: "紫菜蛋花汤", category: "home", portion: "1碗 (250ml)", calories: 64, protein: 4.8, carbs: 3.2, fat: 3.4, defaultSlot: "dinner" },
  { id: "home-10", name: "冬瓜排骨汤", category: "home", portion: "1碗 (去浮油)", calories: 138, protein: 10.5, carbs: 5.6, fat: 8.0, defaultSlot: "dinner" },
];

export const FOOD_LIBRARY = [...SANCAN_LIBRARY, ...TAKEOUT_LIBRARY, ...HOME_LIBRARY];

export const VALID_SLOTS = new Set(MEAL_SLOTS.map((s) => s.id));

export function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

export function formatDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function clampCalorieTarget(value) {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num)) return DEFAULT_CALORIE_TARGET;
  return Math.min(MAX_CALORIE_TARGET, Math.max(MIN_CALORIE_TARGET, num));
}

export function getMacroTargets(calorieTarget = DEFAULT_CALORIE_TARGET) {
  const calories = clampCalorieTarget(calorieTarget);
  return {
    calories,
    protein: Math.round((calories * 0.30) / 4),
    carbs: Math.round((calories * 0.45) / 4),
    fat: Math.round((calories * 0.25) / 9),
  };
}

export function buildDrawnBreakfastFood(name) {
  const ref = SANCAN_NUTRITION[name] || {
    portion: "1份",
    calories: 140,
    protein: 5.0,
    carbs: 24.0,
    fat: 2.5,
  };
  return {
    id: `drawn-bf-${name}`,
    name: `抽签早餐 · ${name}`,
    portion: ref.portion,
    calories: ref.calories,
    protein: ref.protein,
    carbs: ref.carbs,
    fat: ref.fat,
    source: "drawn",
  };
}

export function buildDrawnMealFood(meal) {
  if (!meal || typeof meal !== "object") {
    throw new Error("invalid drawn meal");
  }
  const parts = [meal.meat, meal.vegetable, meal.carbohydrate, meal.fruit];
  const oil = COOKING_OIL_EXTRA[meal.cooking] || { calories: 25, fat: 2.8 };
  let calories = oil.calories;
  let protein = 0;
  let carbs = 0;
  let fat = oil.fat;

  for (const name of parts) {
    const ref = SANCAN_NUTRITION[name];
    if (ref) {
      calories += ref.calories;
      protein += ref.protein;
      carbs += ref.carbs;
      fat += ref.fat;
    }
  }

  return {
    id: `drawn-${meal.cooking}-${parts.join("-")}`,
    name: `${meal.cooking} · ${parts.join(" / ")}`,
    portion: "1套抽签组合",
    calories: Math.round(calories),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
    source: "drawn",
  };
}

export function validateCustomFood(input) {
  const name = String(input?.name || "").trim();
  if (!name) {
    return { ok: false, error: "请填写食物名称" };
  }
  if (name.length > 32) {
    return { ok: false, error: "食物名称请控制在 32 字以内" };
  }
  const slot = VALID_SLOTS.has(input?.slot) ? input.slot : "lunch";
  const calories = Number(input?.calories);
  if (!Number.isFinite(calories) || calories <= 0 || calories > 5000) {
    return { ok: false, error: "请填写合理的热量值（1–5000 kcal）" };
  }

  const parseMacro = (raw, label) => {
    if (raw === "" || raw === null || raw === undefined) return { ok: true, value: 0 };
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 500) {
      return { ok: false, error: `${label}需为 0–500g 的数字` };
    }
    return { ok: true, value: round1(n) };
  };

  const p = parseMacro(input?.protein, "蛋白质");
  if (!p.ok) return p;
  const c = parseMacro(input?.carbs, "碳水");
  if (!c.ok) return c;
  const f = parseMacro(input?.fat, "脂肪");
  if (!f.ok) return f;

  const portion = String(input?.portion || "").trim().slice(0, 20) || "1份 (自定义)";

  return {
    ok: true,
    item: {
      name,
      slot,
      portion,
      calories: Math.round(calories),
      protein: p.value,
      carbs: c.value,
      fat: f.value,
      source: "custom",
    },
  };
}

export function createEmptyPlan(dateKey = formatDateKey(), calorieTarget = DEFAULT_CALORIE_TARGET) {
  return {
    version: 1,
    dateKey,
    calorieTarget: clampCalorieTarget(calorieTarget),
    entries: [],
  };
}

export function addEntryToPlan(plan, food, slot, idFactory) {
  const safeSlot = VALID_SLOTS.has(slot) ? slot : (VALID_SLOTS.has(food.defaultSlot) ? food.defaultSlot : "lunch");
  const existingIdx = plan.entries.findIndex(
    (e) =>
      e.slot === safeSlot &&
      e.name === food.name &&
      e.portion === food.portion &&
      e.calories === Math.round(food.calories)
  );
  if (existingIdx >= 0) {
    const updated = plan.entries.map((e, i) =>
      i === existingIdx ? { ...e, servings: round1(Math.min(20, e.servings + 1)) } : e
    );
    return { ...plan, entries: updated };
  }
  const id = idFactory ? idFactory() : `entry-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const entry = {
    id,
    slot: safeSlot,
    name: food.name,
    portion: food.portion || "1份",
    calories: Math.round(Number(food.calories) || 0),
    protein: round1(food.protein),
    carbs: round1(food.carbs),
    fat: round1(food.fat),
    servings: 1,
    source: food.source || "library",
  };
  return { ...plan, entries: [...plan.entries, entry] };
}

export function updateEntryServings(plan, entryId, delta) {
  const nextEntries = [];
  for (const entry of plan.entries) {
    if (entry.id !== entryId) {
      nextEntries.push(entry);
      continue;
    }
    const nextServings = round1(entry.servings + delta);
    if (nextServings > 0) {
      nextEntries.push({ ...entry, servings: Math.min(20, nextServings) });
    }
  }
  return { ...plan, entries: nextEntries };
}

export function removeEntryFromPlan(plan, entryId) {
  return {
    ...plan,
    entries: plan.entries.filter((e) => e.id !== entryId),
  };
}

export function clearPlanEntries(plan) {
  return {
    ...plan,
    entries: [],
  };
}

export function setCalorieTarget(plan, target) {
  return {
    ...plan,
    calorieTarget: clampCalorieTarget(target),
  };
}

export function computeTotals(entries = []) {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;

  for (const item of entries) {
    const s = Number(item.servings) > 0 ? Number(item.servings) : 1;
    calories += (Number(item.calories) || 0) * s;
    protein += (Number(item.protein) || 0) * s;
    carbs += (Number(item.carbs) || 0) * s;
    fat += (Number(item.fat) || 0) * s;
  }

  return {
    calories: Math.round(calories),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
  };
}

export function computeMetricBudget(consumed, target, isInt = false) {
  const safeTarget = Math.max(1, Number(target) || 1);
  const safeConsumed = Math.max(0, Number(consumed) || 0);
  const diff = safeTarget - safeConsumed;
  const rawPercent = Math.round((safeConsumed / safeTarget) * 100);
  return {
    consumed: isInt ? Math.round(safeConsumed) : round1(safeConsumed),
    target: isInt ? Math.round(safeTarget) : round1(safeTarget),
    remaining: diff >= 0 ? (isInt ? Math.round(diff) : round1(diff)) : 0,
    overBy: diff < 0 ? (isInt ? Math.round(-diff) : round1(-diff)) : 0,
    isOver: diff < 0,
    rawPercent,
    barPercent: Math.min(100, rawPercent),
  };
}

export function computeBudgetStatus(entries = [], calorieTarget = DEFAULT_CALORIE_TARGET) {
  const totals = computeTotals(entries);
  const targets = getMacroTargets(calorieTarget);
  return {
    totals,
    targets,
    calories: computeMetricBudget(totals.calories, targets.calories, true),
    protein: computeMetricBudget(totals.protein, targets.protein, false),
    carbs: computeMetricBudget(totals.carbs, targets.carbs, false),
    fat: computeMetricBudget(totals.fat, targets.fat, false),
  };
}

export function serializePlan(plan) {
  return JSON.stringify({
    version: 1,
    dateKey: plan.dateKey,
    calorieTarget: clampCalorieTarget(plan.calorieTarget),
    entries: Array.isArray(plan.entries) ? plan.entries : [],
  });
}

export function deserializePlan(raw, expectedDateKey = formatDateKey(), fallbackTarget = DEFAULT_CALORIE_TARGET) {
  if (!raw || typeof raw !== "string") {
    return createEmptyPlan(expectedDateKey, fallbackTarget);
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return createEmptyPlan(expectedDateKey, fallbackTarget);
    }
    const calorieTarget = clampCalorieTarget(parsed.calorieTarget ?? fallbackTarget);
    const entries = Array.isArray(parsed.entries)
      ? parsed.entries
          .filter((e) => e && typeof e === "object" && typeof e.name === "string" && e.name.trim())
          .map((e, idx) => ({
            id: typeof e.id === "string" && e.id ? e.id : `restored-${idx}`,
            slot: VALID_SLOTS.has(e.slot) ? e.slot : "lunch",
            name: e.name.trim().slice(0, 48),
            portion: typeof e.portion === "string" && e.portion ? e.portion.slice(0, 24) : "1份",
            calories: Math.max(0, Math.round(Number(e.calories) || 0)),
            protein: Math.max(0, round1(e.protein)),
            carbs: Math.max(0, round1(e.carbs)),
            fat: Math.max(0, round1(e.fat)),
            servings: Math.max(0.5, Math.min(20, round1(Number(e.servings) || 1))),
            source: e.source || "library",
          }))
      : [];

    return {
      version: 1,
      dateKey: expectedDateKey,
      calorieTarget,
      entries,
    };
  } catch {
    return createEmptyPlan(expectedDateKey, fallbackTarget);
  }
}

export function loadPlanFromStorage(storage, dateKey = formatDateKey()) {
  if (!storage) return createEmptyPlan(dateKey);
  try {
    const savedTargetRaw = storage.getItem(TARGET_STORAGE_KEY);
    const savedTarget = savedTargetRaw ? clampCalorieTarget(savedTargetRaw) : DEFAULT_CALORIE_TARGET;
    const raw = storage.getItem(`${STORAGE_KEY_PREFIX}${dateKey}`);
    return deserializePlan(raw, dateKey, savedTarget);
  } catch {
    return createEmptyPlan(dateKey);
  }
}

export function savePlanToStorage(storage, plan) {
  if (!storage || !plan) return false;
  try {
    storage.setItem(TARGET_STORAGE_KEY, String(clampCalorieTarget(plan.calorieTarget)));
    storage.setItem(`${STORAGE_KEY_PREFIX}${plan.dateKey}`, serializePlan(plan));
    return true;
  } catch {
    return false;
  }
}

export function generateDailySummary(plan, dateLabel = plan.dateKey) {
  const status = computeBudgetStatus(plan.entries, plan.calorieTarget);
  const lines = [];
  lines.push(`【三餐签 · 今日搭配小结】${dateLabel}`);
  lines.push(
    `热量：${status.calories.consumed} / ${status.calories.target} kcal（${
      status.calories.isOver
        ? `超出 ${status.calories.overBy} kcal`
        : `剩余 ${status.calories.remaining} kcal`
    }）`
  );
  lines.push(
    `营养素：蛋白 ${status.protein.consumed}/${status.protein.target}g · 碳水 ${status.carbs.consumed}/${status.carbs.target}g · 脂肪 ${status.fat.consumed}/${status.fat.target}g`
  );
  lines.push("");

  for (const slot of MEAL_SLOTS) {
    const slotEntries = plan.entries.filter((e) => e.slot === slot.id);
    if (slotEntries.length === 0) {
      lines.push(`${slot.label}：暂未安排`);
      continue;
    }
    const slotTotal = computeTotals(slotEntries);
    const itemText = slotEntries
      .map((e) => {
        const qty = e.servings === 1 ? "" : `×${e.servings}`;
        return `${e.name}${qty}（${Math.round(e.calories * e.servings)} kcal）`;
      })
      .join("、");
    lines.push(`${slot.label}（${slotTotal.calories} kcal）：${itemText}`);
  }

  lines.push("");
  lines.push("注：热量与营养素按常见分量估算，仅供日常搭配参考。");
  return lines.join("\n");
}

export { cooking };
