const fs=require("fs");
const path=require('path');const APP=require('path').resolve(__dirname,'..');const ts=require(path.join(APP,'node_modules/typescript'));
const cache={};
function load(rel){const file=path.join(APP,'src',rel);if(cache[file])return cache[file].exports;
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText;
 const m={exports:{}};cache[file]=m;
 const req=(id)=>{if(id.startsWith('@/')){const b=id.slice(2);return load(fs.existsSync(path.join(APP,'src',b+'.ts'))?b+'.ts':b+'.tsx')}return require(id)};
 new Function('require','module','exports',out)(req,m,m.exports);return m.exports;}
const S=load('lib/nutrition-summary.ts');
let fail = 0;
const ok = (c, m, x = '') => { if (!c) { fail++; console.log('FAIL', m, x); } else console.log('PASS', m); };
const at = (y, mo, d, h = 12) => new Date(y, mo - 1, d, h).toISOString();
// Periods
const w = S.periodOf('week', new Date(2026, 11, 13)); // Sunday 13 Dec 2026
ok(S.dayKey(w.start) === '2026-12-07' && S.dayKey(w.end) === '2026-12-14', 'week is Monday..Sunday', S.dayKey(w.start));
ok(S.dayKey(S.periodOf('week', new Date(2026, 11, 14)).start) === '2026-12-14', 'Monday starts a new week');
ok(S.dayKey(S.shiftPeriod(S.periodOf('month', new Date(2026, 0, 31)), -1).start) === '2025-12-01', 'previous month across year');
ok(S.periodDays(S.periodOf('month', new Date(2026, 1, 10))).total === 28, 'Feb 2026 has 28 days');
ok(S.periodDays(S.periodOf('year', new Date(2028, 5, 1))).total === 366, 'leap year 366 days');
ok(S.periodDays(w, new Date(2026, 11, 9, 10)).elapsed === 3, 'elapsed days so far (Mon-Wed)');
ok(S.periodDays(S.periodOf('week', new Date(2026, 2, 25))).total === 7, 'week over a DST change still 7 days');
ok(S.dayKey(S.parseDayKey('2026-12-07')) === '2026-12-07' && !S.parseDayKey('x'), 'parse day key');
// Snapshot
const prod = { code: '1', nutriments: { 'fiber_100g': 10, 'proteins_100g': '5', 'sodium_100g': 0.4, 'energy-kj_100g': 418.4, 'sugars_100g': '' }, serving_quantity: 30, serving_quantity_unit: 'g' };
const snap = S.nutritionSnapshot(prod, 'g', { score: 70, kind: 'calculated' });
ok(snap.per100.fiber === 10 && snap.per100.proteins === 5 && !('sugars' in snap.per100), 'snapshot keeps listed values, drops empty (not 0)');
ok(Math.round(snap.per100['energy-kcal']) === 100, 'kJ converted to kcal when kcal missing');
ok(snap.servingQty === 30 && snap.score === 70, 'serving qty and score kept');
ok(S.nutritionSnapshot({ nutriments: {}, serving_quantity: 30, serving_quantity_unit: 'ml' }, 'g').servingQty === undefined, 'serving qty in another unit ignored');
ok(S.parseSnapshot({ per100: { fiber: 3, evil: 9, fat: -1 }, score: 120 }).per100.fiber === 3 && !S.parseSnapshot({ per100: { evil: 1 } }).per100.evil && S.parseSnapshot({ per100: { fat: -1 }, score: 120 }).score === undefined, 'parse rejects unknown keys, negatives, bad score');
// Per-log amounts
const L = (id, eatenAt, portion, extra = {}) => ({ id, source: 'product', barcode: id, name: id, foodKind: 'food', traits: [], eatenAt, portion, ...extra });
ok(S.nutrientInLog(L('a', at(2026, 12, 8), { amount: 50, unit: 'g' }), snap, 'fiber') === 5, '50 g -> per-100 scaled');
ok(S.nutrientInLog(L('a', at(2026, 12, 8), { amount: 2, unit: 'serving' }), snap, 'fiber') === 6, 'servings via serving quantity');
ok(S.nutrientInLog(L('a', at(2026, 12, 8), { amount: 50, unit: 'ml' }), snap, 'fiber') === undefined, 'ml of a per-100 g food unknown');
ok(S.nutrientInLog(L('a', at(2026, 12, 8), undefined), snap, 'fiber') === undefined, 'no amount -> unknown');
ok(S.nutrientInLog(L('a', at(2026, 12, 8), { amount: 50, unit: 'g' }), snap, 'calcium') === undefined, 'unlisted nutrient unknown, not 0');
ok(S.nutrientInLog(L('a', at(2026, 12, 8), { amount: 1, unit: 'serving' }, { source: 'custom' }), snap, 'fiber') === undefined, 'own entries not counted');
// Summary
const snaps = new Map([['a', snap], ['b', snap], ['c', { per100: {}, perServing: {}, score: 40, scoreKind: 'estimate' }]]);
const get = (l) => snaps.get(l.barcode);
const logs = [
  L('a', at(2026, 12, 8), { amount: 100, unit: 'g' }),      // fibre 10, protein 5, sodium 400 mg
  L('b', at(2026, 12, 9), { amount: 100, unit: 'g' }, { estimated: true }),
  L('x', at(2026, 12, 9), undefined),                        // no amount
  L('m', at(2026, 12, 10), { amount: 1, unit: 'serving' }, { source: 'meal', barcode: '' }),
  L('a', at(2026, 12, 20), { amount: 100, unit: 'g' }),      // next week
];
const adult = S.summarizePeriod(logs, get, w, 'adult', new Date(2026, 11, 13, 20));
const fib = adult.nutrients.find((n) => n.info.key === 'fiber');
ok(adult.entries === 4 && adult.days.logged === 3 && adult.withAmount === 2 && adult.withoutAmount === 1 && adult.ownOrMeal === 1, 'counts entries, logged days, missing amounts, meals', JSON.stringify({ e: adult.entries, d: adult.days, w: adult.withAmount }));
ok(fib.total === 20 && fib.known === 2 && fib.estimated === 1, 'fibre total from known entries, estimate flagged');
ok(fib.assessment === 'insufficient', 'coverage 2/4 -> insufficient (no "below" claim)');
const sod = adult.nutrients.find((n) => n.info.key === 'sodium');
ok(sod.total === 800 && sod.assessment === 'insufficient', 'sodium 800 mg over 3 logged days, low coverage -> insufficient', sod.assessment);
const full = S.summarizePeriod(logs.slice(0, 2), get, w, 'adult', new Date(2026, 11, 13));
ok(full.nutrients.find((n) => n.info.key === 'fiber').assessment === 'below', 'full coverage, 10 g/day < 28 -> below');
const salty = S.summarizePeriod([L('s', at(2026, 12, 8), { amount: 600, unit: 'g' }), L('x', at(2026, 12, 8), undefined)], (l) => (l.barcode === 's' ? snap : undefined), w, 'adult');
ok(salty.nutrients.find((n) => n.info.key === 'sodium').assessment === 'nearLimit', 'known 2400 mg/day -> near/above limit even with partial data');
ok(salty.nutrients.find((n) => n.info.key === 'energy-kcal').assessment === 'info', 'energy never judged');
const kid = S.summarizePeriod(logs.slice(0, 2), get, w, 'under19');
ok(kid.nutrients.every((n) => n.assessment === 'notCompared' || n.assessment === 'info'), 'under 19: no adult comparisons');
ok(S.summarizePeriod(logs.slice(0, 2), get, w, undefined).nutrients.every((n) => ['notCompared', 'info'].includes(n.assessment)), 'age not set: no comparisons');
ok(adult.score.value === 70 && adult.score.scored === 2 && adult.score.confidence === 'medium', 'score avg of scored entries; 2/4 -> medium', JSON.stringify(adult.score));
const withEst = S.summarizePeriod([L('c', at(2026, 12, 8), { amount: 1, unit: 'g' })], get, w, 'adult');
ok(withEst.score.confidence === 'medium' && withEst.score.estimatedOrProvisional === 1, 'estimated score lowers confidence');
const empty = S.summarizePeriod([], get, w, 'adult');
ok(empty.entries === 0 && !empty.score && empty.nutrients.find((n) => n.info.key === 'fiber').assessment === 'insufficient', 'empty period: no score, insufficient');
ok(!S.comparable(full, empty) && S.comparable(adult, adult), 'comparison only with enough logged days');
console.log(fail ? `${fail} FAILED` : 'ALL PASSED');
