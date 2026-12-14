// Chart maths: ring geometry, bar scaling, meters, entries over a period, week strip, spoken summaries.
const fs = require('fs');
const path = require('path');
const APP = path.resolve(__dirname, '..');
const ts = require(path.join(APP, 'node_modules/typescript'));
const cache = {};
function load(rel) {
  const file = path.join(APP, 'src', rel);
  if (cache[file]) return cache[file].exports;
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: 1, target: 9 } }).outputText;
  const m = { exports: {} };
  cache[file] = m;
  const req = (id) => (id.startsWith('@/') ? load(fs.existsSync(path.join(APP, 'src', id.slice(2) + '.ts')) ? id.slice(2) + '.ts' : id.slice(2) + '.tsx') : require(id));
  new Function('require', 'module', 'exports', out)(req, m, m.exports);
  return m.exports;
}
const C = load('lib/chart-math.ts');
const S = load('lib/nutrition-summary.ts');
let fail = 0;
const ok = (m, c, x = '') => (c ? console.log('PASS', m) : (fail++, console.log('FAIL', m, x)));
const near = (a, b) => Math.abs(a - b) < 1e-9;

// Ring
const g0 = C.ringGeometry(100, 10, 0), g50 = C.ringGeometry(100, 10, 0.5), g100 = C.ringGeometry(100, 10, 1);
ok('ring radius inside the stroke', g0.r === 45 && near(g0.c, 2 * Math.PI * 45));
ok('ring 0 / 50 / 100 %', near(g0.offset, g0.c) && near(g50.offset, g50.c / 2) && near(g100.offset, 0));
ok('ring clamps bad input', near(C.ringGeometry(100, 10, 1.7).offset, 0) && near(C.ringGeometry(100, 10, NaN).offset, g0.c) && near(C.ringGeometry(100, 10, -1).offset, g0.c));

// Bars
ok('bars: empty and all-zero give zeros', C.barFractions([]).length === 0 && C.barFractions([0, 0]).every((v) => v === 0));
ok('bars: relative to the tallest', JSON.stringify(C.barFractions([1, 2, 4, 0])) === '[0.25,0.5,1,0]');

// Meter
const m1 = C.meterScale(10, 20), m2 = C.meterScale(50, 20);
ok('meter: reference at 80% when under it', near(m1.marker, 0.8) && near(m1.fill, 0.4));
ok('meter: amount over reference fills track, marker moves left', near(m2.fill, 1) && near(m2.marker, 0.4));
ok('meter: no reference or bad value draws nothing', C.meterScale(5, 0).fill === 0 && C.meterScale(NaN, 10).fill === 0 && C.meterScale(-1, 10).marker === 0);

// Entries over a week (Mon 7 – Sun 13 Dec 2026), "now" is Wed 9 Dec: Thu–Sun aren't shown
const at = (y, mo, d, h = 12) => new Date(y, mo - 1, d, h).toISOString();
const wk = S.periodOf('week', new Date(2026, 11, 9));
const pts = C.entriesOverPeriod([at(2026, 12, 7), at(2026, 12, 7, 18), at(2026, 12, 9), at(2026, 12, 14), at(2026, 12, 6)], wk, new Date(2026, 11, 9, 15));
ok('week: only days so far, counts per day, others in range ignored', pts.length === 3 && pts.map((p) => p.value).join() === '2,0,1', JSON.stringify(pts.map((p) => [p.key, p.value])));
const yr = C.entriesOverPeriod([at(2026, 1, 5), at(2026, 1, 20), at(2026, 3, 1)], S.periodOf('year', new Date(2026, 5, 1)), new Date(2026, 3, 10));
ok('year: per month up to now', yr.length === 4 && yr.map((p) => p.value).join() === '2,0,1,0', JSON.stringify(yr.map((p) => p.value)));
const mo = C.entriesOverPeriod([], S.periodOf('month', new Date(2026, 1, 1)), new Date(2026, 5, 1));
ok('past month: every day, leap-safe (Feb 2026 = 28)', mo.length === 28 && mo.every((p) => p.value === 0));

// Week strip
const strip = C.weekStrip([at(2026, 12, 8), at(2026, 12, 8), at(2026, 12, 13)], new Date(2026, 11, 9), new Date(2026, 11, 9, 10));
ok('strip: Monday first, 7 days', strip.length === 7 && strip[0].date.getDay() === 1);
ok('strip: counts, today, future flagged', strip[1].count === 2 && strip[2].isToday && !strip[2].isFuture && strip[6].isFuture && strip[6].count === 1);

// Spoken summary
ok('summary: nothing logged', C.barsSummary(pts.map((p) => ({ ...p, value: 0 })), 'day') === 'No entries on any day so far.');
ok('summary: names the busiest day', /^Entries on 2 of 3 days\. Most: 2 on /.test(C.barsSummary(pts, 'day')), C.barsSummary(pts, 'day'));

// Score over a period
{
  const wk = S.periodOf('week', new Date(2026, 2, 4)); // Mon 2 Mar - Sun 8 Mar 2026
  const asked = [];
  const sp = C.scoreOverPeriod(wk, new Date(2026, 2, 5, 12), (p) => (asked.push(p), p.start.getDate() === 3 ? 61 : undefined));
  ok('score per day: only days so far', sp.length === 4, sp.length);
  ok('score per day: asks one day at a time', asked.every((p) => p.kind === 'day') && asked[0].start.getDate() === 2);
  ok('score per day: unscored stays undefined, never 0', sp[0].value === undefined && sp[1].value === 61 && sp.filter((p) => p.value === undefined).length === 3);
  const yr = C.scoreOverPeriod(S.periodOf('year', new Date(2026, 5, 1)), new Date(2026, 3, 10), (p) => (p.kind === 'month' ? 50 : undefined));
  ok('score per year: one point per month so far', yr.length === 4 && yr.every((p) => p.value === 50), yr.length);
  ok('score summary: none', C.scoreSummary(sp.map((p) => ({ ...p, value: undefined })), 'day') === 'No scored days yet.');
  ok('score summary: one', /^Score on 1 of 4 days\. 61 on /.test(C.scoreSummary(sp, 'day')), C.scoreSummary(sp, 'day'));
}

// Smooth line
{
  const segs = C.smoothPath([40, 60, undefined, 80, undefined], 500, 100);
  ok('line: splits at gaps', segs.length === 2 && segs[0].points.length === 2 && segs[1].points.length === 1);
  ok('line: points centred in slots, 0-100 scale', near(segs[0].points[0].x, 50) && near(segs[0].points[0].y, 60) && near(segs[1].points[0].x, 350) && near(segs[1].points[0].y, 20));
  ok('line: single point is a move only', segs[1].d === 'M350 20');
  ok('line: empty input', C.smoothPath([], 100, 100).length === 0 && C.smoothPath([undefined], 100, 100).length === 0);
  const wavy = C.smoothPath([100, 0, 100, 0], 400, 100);
  const ys = wavy[0].d.match(/-?[\d.]+/g).map(Number).filter((_, i) => i % 2 === 1);
  ok('line: curve never leaves the chart', ys.every((y) => y >= 0 && y <= 100), ys.join(','));
  ok('line: area closes along the bottom', / L250 100 L50 100 Z$/.test(C.smoothPath([10, 20, 30], 300, 100)[0].area), C.smoothPath([10, 20, 30], 300, 100)[0].area);
}

console.log(fail ? `${fail} FAILED` : 'ALL PASSED');
