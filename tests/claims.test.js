// FDA claim checks: values just below, at and just above each limit; the per-50 g rule; % of calories; missing data.
const { makeLoader, checker } = require('./_load');
const { check, done } = checker();
const C = makeLoader({})('lib/claims.ts');

const one = (tag, serving, nutriments) => {
  const r = C.checkClaims({ labels_tags: [tag], serving_size: serving, nutriments });
  return r[0];
};
const is = (label, r, status) => check(label, r && r.status === status, r ? `${r.status}: ${r.detail}` : 'no result');

// Fat free: less than 0.5 g (strict)
is('fat free 0.49 g meets', one('en:no-fat', '40 g', { fat_serving: 0.49 }), 'meets');
is('fat free 0.5 g does not', one('en:no-fat', '40 g', { fat_serving: 0.5 }), 'does_not_meet');
// Low fat: at most 3 g
is('low fat 3 g meets', one('en:low-fat', '40 g', { fat_serving: 3 }), 'meets');
is('low fat 3.01 g does not', one('en:low-fat', '40 g', { fat_serving: 3.01 }), 'does_not_meet');
// Small serving: also per 50 g
is('low fat 30 g serving, 2 g/serving but 8 g/100 g (4 g/50 g) does not', one('en:low-fat', '30 g', { fat_serving: 2, fat_100g: 8 }), 'does_not_meet');
is('low fat 30 g serving, 6 g/100 g (3 g/50 g) meets', one('en:low-fat', '30 g', { fat_serving: 1.8, fat_100g: 6 }), 'meets');
is('low fat small serving without per-100 g: cannot confirm', one('en:low-fat', '25 g', { fat_serving: 1 }), 'cannot_confirm');
is('low fat 31 g serving skips the 50 g test', one('en:low-fat', '31 g', { fat_serving: 2, fat_100g: 8 }), 'meets');
// Computed from per 100 g when no per-serving value
is('per-serving computed from per 100 g', one('en:low-fat', '50 g', { fat_100g: 6 }), 'meets');
is('computed just over', one('en:low-fat', '50 g', { fat_100g: 6.1 }), 'does_not_meet');
// Sodium (mg) from sodium or salt
is('sodium free 4.9 mg meets', one('en:no-sodium', '40 g', { sodium_serving: 0.0049 }), 'meets');
is('sodium free 5 mg does not', one('en:no-sodium', '40 g', { sodium_serving: 0.005 }), 'does_not_meet');
is('salt free uses the sodium rule', one('en:no-salt', '40 g', { sodium_serving: 0.004 }), 'meets');
is('low sodium 140 mg meets', one('en:low-sodium', '100 g', { sodium_serving: 0.14 }), 'meets');
is('low sodium 141 mg does not', one('en:low-sodium', '100 g', { sodium_serving: 0.141 }), 'does_not_meet');
is('low sodium from salt (0.35 g salt = 140 mg)', one('en:low-sodium', '100 g', { salt_serving: 0.35 }), 'meets');
is('very low sodium 35 mg meets, 36 does not', one('en:very-low-sodium', '100 g', { sodium_serving: 0.035 }), 'meets');
is('very low sodium 36 mg', one('en:very-low-sodium', '100 g', { sodium_serving: 0.036 }), 'does_not_meet');
is('low salt is not an FDA term', one('en:low-salt', '100 g', {}), 'cannot_confirm');
// Sugar free, low calorie
is('sugar free 0.4 g', one('en:no-sugar', '40 g', { sugars_serving: 0.4 }), 'meets');
is('sugar free 0.5 g', one('en:no-sugar', '40 g', { sugars_serving: 0.5 }), 'does_not_meet');
is('low calorie 40 kcal', one('en:low-energy', '100 g', { 'energy-kcal_serving': 40 }), 'meets');
is('low calorie 41 kcal', one('en:low-energy', '100 g', { 'energy-kcal_serving': 41 }), 'does_not_meet');
is('no added sugar not checkable', one('en:no-added-sugar', '40 g', {}), 'cannot_confirm');
// Low saturated fat: 1 g and 15% of calories
is('low sat fat 1 g, 60 kcal (15%) meets', one('en:low-saturated-fat', '40 g', { 'saturated-fat_serving': 1, 'energy-kcal_serving': 60 }), 'meets');
is('low sat fat 1 g, 59 kcal (15.3%) does not', one('en:low-saturated-fat', '40 g', { 'saturated-fat_serving': 1, 'energy-kcal_serving': 59 }), 'does_not_meet');
is('low sat fat without calories: cannot confirm', one('en:low-saturated-fat', '40 g', { 'saturated-fat_serving': 1 }), 'cannot_confirm');
is('sat fat free needs trans fat listed', one('en:no-saturated-fat', '40 g', { 'saturated-fat_serving': 0.1 }), 'cannot_confirm');
is('sat fat free with trans fat 0', one('en:no-saturated-fat', '40 g', { 'saturated-fat_serving': 0.1, 'trans-fat_serving': 0 }), 'meets');
// Fiber: 10% / 20% of 28 g
is('source of fibre 2.8 g meets', one('en:source-of-fibre', '40 g', { fiber_serving: 2.8 }), 'meets');
is('source of fibre 2.79 g does not', one('en:source-of-fibre', '40 g', { fiber_serving: 2.79 }), 'does_not_meet');
is('high fibre 5.6 g meets', one('en:high-fibres', '40 g', { fiber_serving: 5.6 }), 'meets');
is('high fibre 5.5 g does not', one('en:high-fibres', '40 g', { fiber_serving: 5.5 }), 'does_not_meet');
// Protein: below threshold is a clear no; at or above can't be confirmed (quality adjustment)
is('protein 4.9 g does not meet source', one('en:source-of-proteins', '40 g', { proteins_serving: 4.9 }), 'does_not_meet');
is('protein 12 g high: cannot confirm (quality)', one('en:high-proteins', '40 g', { proteins_serving: 12 }), 'cannot_confirm');
// Missing data
is('no serving size: cannot confirm', one('en:low-fat', undefined, { fat_100g: 1 }), 'cannot_confirm');
is('value not listed: cannot confirm, never 0', one('en:no-sugar', '40 g', {}), 'cannot_confirm');
check('no claim labels: no results', C.checkClaims({ labels_tags: ['en:organic'] }).length === 0);
check('every result cites a CFR section', C.RULES.every((r) => /21 CFR 101\.\d+/.test(r.source)));
done();
