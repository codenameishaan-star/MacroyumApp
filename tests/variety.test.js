// Daily Health variety: different foods and food groups in a period.
const { makeLoader, checker } = require('./_load');
const { check, done } = checker();
const S = makeLoader({})('lib/nutrition-summary.ts');

const week = S.periodOf('week', new Date(2026, 11, 9)); // Mon 7 Dec – Sun 13 Dec 2026
const at = (d) => new Date(2026, 11, d, 12).toISOString();
const log = (o) => ({ id: Math.random().toString(36), source: 'product', barcode: '', name: 'x', foodKind: 'food', traits: [], eatenAt: at(9), ...o });

const logs = [
  log({ barcode: '111', name: 'Oats', foodKind: 'grains' }),
  log({ barcode: '111', name: 'Oats', foodKind: 'grains', eatenAt: at(10) }), // same food twice
  log({ barcode: '222', name: 'Milk', foodKind: 'dairy' }),
  log({ source: 'custom', name: ' Apple ', foodKind: 'produce' }),
  log({ source: 'custom', name: 'apple', foodKind: 'produce' }), // same own entry, different case/space
  log({ barcode: '333', name: 'Water', foodKind: 'water' }),
  log({ barcode: '444', name: 'Thing', foodKind: 'food' }),
  log({ source: 'meal', name: 'Salad', foodKind: 'food', items: [{ barcode: '555', name: 'Lettuce' }, { barcode: '', name: 'Dressing' }, { barcode: '222', name: 'Milk' }] }),
  log({ barcode: '999', name: 'Last week', foodKind: 'meat', eatenAt: new Date(2026, 11, 6, 12).toISOString() }),
  log({ barcode: '888', name: 'Bad kind', foodKind: 'spaceship' }),
];
const v = S.varietyOf(logs, week);
// Foods: 111, 222, custom:apple, 333, 444, 555, custom:dressing, 888 = 8 (meal itself not counted, its milk is 222)
check('distinct foods counted once each', v.foods === 8, String(v.foods));
check('groups: grains, dairy, produce only (no water/food/unknown, not last week)', v.groups.map((g) => g.kind).join() === 'produce,dairy,grains', v.groups.map((g) => g.kind).join());
check('groups have labels', v.groups[0].label === 'Fruit & vegetables');
const empty = S.varietyOf([], week);
check('empty period: zero foods, no groups', empty.foods === 0 && empty.groups.length === 0);
check('meal without items counts by its name', S.varietyOf([log({ source: 'meal', name: 'Stew' })], week).foods === 1);
done();
