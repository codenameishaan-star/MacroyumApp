// Side-by-side compare rows: "better" direction, ties, missing values and mixed bases.
const { makeLoader, checker } = require('./_load');
const { check, done } = checker();
const C = makeLoader({ 'expo-constants': { default: { expoConfig: {} } }, 'react-native': { Platform: { OS: 'ios' } } })('lib/compare.ts');
const row = (rows, label) => rows.find((r) => r.label.startsWith(label));

const a = { quantity: '400 g', nutriments: { sugars_100g: 10, salt_100g: 1, proteins_100g: 5, fiber_100g: 3, fat_100g: 20 } };
const b = { quantity: '300 g', nutriments: { sugars_100g: 20, salt_100g: 1, proteins_100g: 8, fat_100g: 5 } };
const rows = C.compareRows(a, b);
check('lower sugars wins', row(rows, 'Sugars').better === 'a' && row(rows, 'Sugars').why === 'lower sugars');
check('higher protein wins', row(rows, 'Protein').better === 'b');
check('tie has no winner', row(rows, 'Salt').better === undefined);
check('fat has no direction', row(rows, 'Fat').better === undefined);
check('missing value shows not listed, no winner', row(rows, 'Fiber').b === 'not listed' && row(rows, 'Fiber').better === undefined);
check('basis label per 100 g', row(rows, 'Sugars').label === 'Sugars per 100 g');
check('energy kJ row left out', !rows.some((r) => r.label.includes('kJ')));
const drink = { quantity: '1 l', nutriments: { sugars_100g: 5 } };
const mixed = C.compareRows(a, drink);
check('food vs drink: no winner on per-100 values', row(mixed, 'Sugars').better === undefined && row(mixed, 'Sugars').label.includes('100 g/ml'));
const allergy = C.compareRows({ ingredients_tags: ['en:milk'], allergens_tags: ['en:milk'], traces_tags: ['en:nuts'] }, {});
check('allergens and traces named', row(allergy, 'Allergens').a === 'Milk; may contain Tree nuts');
check('no ingredients listed: allergens not listed (never "none")', row(allergy, 'Allergens').b === 'not listed');
check('Nutri-Score missing says not listed', row(allergy, 'Nutri-Score').a === 'not listed');
done();
