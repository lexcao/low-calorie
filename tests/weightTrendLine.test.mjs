import test from 'node:test';
import assert from 'node:assert/strict';
import { movingAverage, movingAverageSeries, weeklyAverageComparison, trendVerdict } from '../src/helper/weightTrendLine.mjs';
import { shiftDateKey } from '../src/helper/dates.mjs';

const today = '2027-01-02';
const day = (n) => shiftDateKey(today, n); // n 为相对今天的偏移（负数表示之前）
const series = (pairs) => Object.fromEntries(pairs.map(([n, w]) => [day(n), w]));

test('连续记录：7 日均线为该日及之前 6 天的平均', () => {
  const w = series([[-6, 70], [-5, 70.2], [-4, 70.4], [-3, 70.6], [-2, 70.8], [-1, 71], [0, 71.2]]);
  assert.equal(movingAverage(w, today), 70.6);
  // 前一天的窗口只含 6 条
  assert.equal(movingAverage(w, day(-1)), 70.5);
});

test('隔天缺记：按实际记录条数平均，缺记日不补值', () => {
  const w = series([[-6, 70], [-4, 71], [-2, 72], [0, 73]]);
  assert.equal(movingAverage(w, today), 71.5);
  assert.equal(movingAverage(w, day(-2)), 71);
});

test('窗口内仅 1 条记录时不画均线', () => {
  const w = series([[-10, 69], [0, 70]]);
  assert.equal(movingAverage(w, today), null);
  assert.equal(movingAverage(w, day(-10)), null);
  // 该日没有记录时也不返回均线
  assert.equal(movingAverage(w, day(-1)), null);
});

test('第 7/8 天跨窗边界：前第 6 天计入，前第 7 天不计入', () => {
  const inside = series([[-6, 80], [0, 70]]);
  assert.equal(movingAverage(inside, today), 75);
  const outside = series([[-7, 80], [0, 70]]);
  assert.equal(movingAverage(outside, today), null);
  const both = series([[-7, 90], [-6, 72], [-3, 71], [0, 70]]);
  assert.equal(movingAverage(both, today), 71);
});

test('自定义窗口长度', () => {
  const w = series([[-2, 70], [-1, 71], [0, 72]]);
  assert.equal(movingAverage(w, today, 2), 71.5);
  assert.equal(movingAverage(w, today, 3), 71);
});

test('无效体重与无效日期被忽略', () => {
  const w = { ...series([[-1, 70], [0, 71]]), [day(-2)]: 500, [day(-3)]: 'abc', bad: 70 };
  assert.equal(movingAverage(w, today), 70.5);
  assert.equal(movingAverage(w, '2027-02-30'), null);
  assert.equal(movingAverage(null, today), null);
});

test('均线序列：只含有记录日期、按日期升序，记录不足处为 null', () => {
  const w = series([[-9, 70], [-3, 71], [-1, 72], [0, 71.5]]);
  const keys = Array.from({ length: 7 }, (_, i) => day(i - 6));
  assert.deepEqual(movingAverageSeries(w, keys), [
    { dateKey: day(-3), weight: 71, average: 70.5 },
    { dateKey: day(-1), weight: 72, average: 71.5 },
    { dateKey: today, weight: 71.5, average: 71.5 },
  ]);
});

test('两段周均对比：近 7 天与前 7 天', () => {
  const w = series([
    [-13, 72], [-11, 72.4], [-9, 71.8], [-7, 72.2], // 前 7 天：72.1
    [-6, 71.6], [-4, 71.2], [-2, 71.8], [0, 71],    // 近 7 天：71.4
  ]);
  const r = weeklyAverageComparison(w, today);
  assert.equal(r.insufficient, false);
  assert.equal(r.previousAverage, 72.1);
  assert.equal(r.recentAverage, 71.4);
  assert.equal(r.previousCount, 4);
  assert.equal(r.recentCount, 4);
  assert.equal(r.diff, -0.7);
  assert.equal(trendVerdict(r.diff), '下降 0.7 kg');
});

test('周均对比边界：今天与第 7 天前属于近 7 天，第 8 天前属于前 7 天，第 15 天前不计入', () => {
  const w = series([[-14, 80], [-13, 74], [-7, 73], [-6, 71], [0, 70], [-15, 60]]);
  const r = weeklyAverageComparison(w, today);
  assert.equal(r.recentCount, 2);
  assert.equal(r.previousCount, 2);
  assert.equal(r.recentAverage, 70.5);
  assert.equal(r.previousAverage, 73.5);
});

test('记录不足降级：任一段少于 2 条', () => {
  const a = weeklyAverageComparison(series([[0, 70], [-8, 71], [-9, 72]]), today);
  assert.equal(a.insufficient, true);
  assert.equal(a.diff, null);
  assert.equal(a.recentCount, 1);
  assert.equal(a.previousCount, 2);
  const b = weeklyAverageComparison(series([[0, 70], [-1, 70.5], [-8, 71]]), today);
  assert.equal(b.insufficient, true);
  const c = weeklyAverageComparison({}, today);
  assert.equal(c.insufficient, true);
  assert.equal(c.recentAverage, null);
  assert.equal(weeklyAverageComparison({}, 'bad').insufficient, true);
});

test('trendVerdict：|diff| < 0.2 基本持平，边界 0.2 给出方向', () => {
  assert.equal(trendVerdict(0), '基本持平');
  assert.equal(trendVerdict(0.1), '基本持平');
  assert.equal(trendVerdict(-0.1), '基本持平');
  assert.equal(trendVerdict(0.2), '上升 0.2 kg');
  assert.equal(trendVerdict(-0.2), '下降 0.2 kg');
  assert.equal(trendVerdict(-1.26), '下降 1.3 kg');
  assert.equal(trendVerdict(null), '');
});

test('1 位小数精度', () => {
  const w = series([[-2, 70.1], [-1, 70.2], [0, 70.2]]);
  assert.equal(movingAverage(w, today), 70.2); // 70.1666…
  const w2 = series([[-1, 70], [0, 70.1]]);
  assert.equal(movingAverage(w2, today), 70.1); // 70.05 → 70.1（与 round1 一致）
  const r = weeklyAverageComparison(series([[0, 70.1], [-1, 70.2], [-2, 70.2], [-8, 70.3], [-9, 70.4], [-10, 70.4]]), today);
  assert.equal(r.recentAverage, 70.2);
  assert.equal(r.previousAverage, 70.4);
  assert.equal(r.diff, -0.2);
});
