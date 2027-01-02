import { isDateKey, shiftDateKey } from './dates.mjs';
import { round1 } from './planner.mjs';

// 体重 7 日均线与周均对比：只读 log.weights，不新增任何存储字段。

const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

// 与 log.mjs 的体重有效范围一致：20–300 kg
function validWeight(value) {
  const n = num(value);
  return Number.isFinite(n) && n >= 20 && n <= 300 ? n : null;
}

function weightOn(weights, dateKey) {
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) return null;
  return Object.hasOwn(weights, dateKey) ? validWeight(weights[dateKey]) : null;
}

function mean(values) {
  return round1(values.reduce((sum, v) => sum + v, 0) / values.length);
}

// 某日及之前 window - 1 天内的有效体重（按实际记录条数，缺记日不补值）
function windowValues(weights, dateKey, window) {
  const values = [];
  for (let i = 0; i < window; i++) {
    const w = weightOn(weights, shiftDateKey(dateKey, -i));
    if (w !== null) values.push(w);
  }
  return values;
}

/**
 * 某个有记录日期的 7 日均线值：该日及之前 window - 1 天内所有有效体重的平均。
 * 该日没有有效记录、或窗口内有效记录少于 2 条时返回 null（不画均线）。保留 1 位小数。
 */
export function movingAverage(weights, dateKey, window = 7) {
  if (!isDateKey(dateKey) || !Number.isInteger(window) || window < 1) return null;
  if (weightOn(weights, dateKey) === null) return null;
  const values = windowValues(weights, dateKey, window);
  return values.length < 2 ? null : mean(values);
}

/**
 * 一段日期内每个有记录日期的均线点，按日期升序：[{ dateKey, weight, average }]。
 * average 为 null 表示该点不画均线。
 */
export function movingAverageSeries(weights, dateKeys, window = 7) {
  return (dateKeys || [])
    .filter(k => isDateKey(k) && weightOn(weights, k) !== null)
    .sort()
    .map(dateKey => ({ dateKey, weight: validWeight(weights[dateKey]), average: movingAverage(weights, dateKey, window) }));
}

function segment(weights, endKey, length) {
  const values = [];
  for (let i = 0; i < length; i++) {
    const w = weightOn(weights, shiftDateKey(endKey, -i));
    if (w !== null) values.push(w);
  }
  return { count: values.length, average: values.length ? mean(values) : null };
}

/**
 * 近 7 天（含今天）平均 vs 前 7 天（第 8–14 天前）平均。
 * 任一段少于 2 条记录时 insufficient 为 true，diff 为 null。
 * diff = 近 7 天平均 − 前 7 天平均（负数表示下降）。
 */
export function weeklyAverageComparison(weights, todayKey) {
  const empty = { insufficient: true, recentAverage: null, previousAverage: null, recentCount: 0, previousCount: 0, diff: null };
  if (!isDateKey(todayKey)) return empty;
  const recent = segment(weights, todayKey, 7);
  const previous = segment(weights, shiftDateKey(todayKey, -7), 7);
  const insufficient = recent.count < 2 || previous.count < 2;
  return {
    insufficient,
    recentAverage: recent.average,
    previousAverage: previous.average,
    recentCount: recent.count,
    previousCount: previous.count,
    diff: insufficient ? null : round1(recent.average - previous.average),
  };
}

/** 纯数字描述：|diff| < 0.2 kg 为「基本持平」，否则「下降 X kg」/「上升 X kg」。 */
export function trendVerdict(diff) {
  const d = num(diff);
  if (!Number.isFinite(d)) return '';
  const r = round1(d);
  if (Math.abs(r) < 0.2) return '基本持平';
  return (r < 0 ? '下降 ' : '上升 ') + Math.abs(r).toFixed(1) + ' kg';
}
