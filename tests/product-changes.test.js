// Changes between a saved scan snapshot and the product now.
const { makeLoader, checker } = require('./_load');
const { check, done } = checker();
const P = makeLoader({})('lib/product-changes.ts');

const product = { nutriments: { sugars_100g: 12, salt_100g: 1, 'energy-kcal_100g': 500, fat_100g: '30' }, ingredients_tags: ['en:sugar', 'en:palm-oil'], last_modified_t: 100 };
const f = P.factsOf(product);
check('snapshot keeps listed values only (string read as number)', f.per100.sugars === 12 && f.per100.fat === 30 && !('fiber' in f.per100));
check('snapshot keeps ingredients and modified time', f.ingredients.length === 2 && f.modified === 100);
check('at most 40 ingredients kept', P.factsOf({ ingredients_tags: Array.from({ length: 60 }, (_, i) => `en:x${i}`) }).ingredients.length === 40);

const now = (n, ing = ['en:sugar', 'en:palm-oil']) => P.factsOf({ nutriments: n, ingredients_tags: ing });
check('no change: nothing', P.factChanges(f, now(product.nutriments)).length === 0);
const sugar = P.factChanges(f, now({ ...product.nutriments, sugars_100g: 9 }));
check('sugar 12 → 9 reported', sugar.length === 1 && sugar[0].text === 'Sugars 12 → 9 g per 100 g/ml');
check('0.1 g rounding change ignored', P.factChanges(f, now({ ...product.nutriments, sugars_100g: 12.1 })).length === 0);
check('0.2 g but under 3% ignored (12 → 12.3 is 2.4%)', P.factChanges(f, now({ ...product.nutriments, sugars_100g: 12.3 })).length === 0);
check('0.4 g and 3.2% reported (12 → 12.4)', P.factChanges(f, now({ ...product.nutriments, sugars_100g: 12.4 })).length === 1);
check('1 kcal ignored, 2 kcal reported only if 3%', P.factChanges(f, now({ ...product.nutriments, 'energy-kcal_100g': 501 })).length === 0 && P.factChanges(f, now({ ...product.nutriments, 'energy-kcal_100g': 520 })).length === 1);
check('salt 0.05 → 0.25 reported (small values)', P.factChanges(now({ salt_100g: 0.05 }), now({ salt_100g: 0.25 })).length === 1);
const gone = P.factChanges(f, now({ sugars_100g: 12, 'energy-kcal_100g': 500, fat_100g: 30 }));
check('value no longer listed is said, not shown as 0', gone.length === 1 && /Salt no longer listed/.test(gone[0].text));
check('newly listed value', /Fiber now listed/.test(P.factChanges(f, now({ ...product.nutriments, fiber_100g: 3 }))[0].text));
const ing = P.factChanges(f, now(product.nutriments, ['en:sugar', 'en:sunflower-oil']));
check('ingredients added and removed', ing.map((c) => c.text).join('|') === 'Ingredients added: Sunflower oil|Ingredients removed: Palm oil');
check('no ingredient list now: not reported as all removed', P.factChanges(f, now(product.nutriments, [])).length === 0);
check('older record without facts: nothing', P.factChanges(undefined, f).length === 0 && P.factChanges({ per100: null }, f).length === 0 && P.factChanges('junk', f).length === 0);
done();
