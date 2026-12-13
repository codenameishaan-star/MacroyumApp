import { sameBarcode, dataIssues, fieldSources, normalizeQuantity, dedupeProducts } from '../src/lib/product-quality.ts';
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
ok(sameBarcode('0012345678905', '012345678905'), 'leading zeros');
ok(!sameBarcode('3017620422003', '3017620422004'), 'different');
ok(!sameBarcode('', ''), 'empty');
ok(dataIssues({ code: '1', nutriments: {} }, '2')[0]?.includes('returned barcode'), 'mismatch flagged');
ok(dataIssues({ code: '0123', nutriments: {} }, '123').length === 0, 'zero-padded ok');
ok(dataIssues({ nutriments: { 'fat_100g': 5, 'saturated-fat_100g': 9 } }).some((i) => i.includes('Saturated')), 'sat>fat');
ok(dataIssues({ nutriments: { 'carbohydrates_100g': 10, 'sugars_100g': 20 } }).some((i) => i.includes('Sugars')), 'sugar>carbs');
ok(dataIssues({ nutriments: { 'energy-kcal_100g': 100, 'energy-kj_100g': 100 } }).some((i) => i.includes('kJ')), 'kcal/kj');
ok(dataIssues({ nutriments: { 'energy-kcal_100g': 539, 'energy-kj_100g': 2252, 'fat_100g': 30.9, 'saturated-fat_100g': 10.6, 'carbohydrates_100g': 57.5, 'sugars_100g': 56.3, 'proteins_100g': 6.3, 'salt_100g': 0.107 } }).length === 0, 'Nutella clean');
ok(dataIssues({ nutriments: { 'fat_100g': '0', 'carbohydrates_100g': '' } }).length === 0, 'strings ok');
ok(dataIssues({ data_quality_errors_tags: ['en:nutrition-data-per-serving-missing-serving-size', 'en:weird'] }).length === 2, 'source flags + unknown count');
const fs1 = fieldSources({ product_name: 'X', nutriments: { 'fat_100g': 0 }, states_tags: ['en:nutrition-photo-selected'] });
ok(fs1.fields.find((f) => f.label === 'Nutrition facts').status === 'contributed', 'zero is a value, not missing');
ok(fs1.fields.find((f) => f.label === 'Brand').status === 'missing', 'brand missing');
ok(fieldSources({ product_name: 'X', states_tags: ['en:checked'] }).fields[0].status === 'checked', 'checked');
ok(fieldSources({ nutriments: { 'fat_unit': 'g' } }).fields.find((f) => f.label === 'Nutrition facts').status === 'missing', 'unit only = missing');
ok(normalizeQuantity('500 g') === '500g' && normalizeQuantity('0,5 kg') === '500g' && normalizeQuantity('500g') === '500g', 'grams');
ok(normalizeQuantity('1 L') === '1000ml' && normalizeQuantity('100 cl') === '1000ml', 'litres');
ok(normalizeQuantity('6 x 125 g') !== normalizeQuantity('125 g'), 'multipack not merged');
const d = dedupeProducts([
  { code: '1', product_name: 'Crème Fraîche', brands: 'Brand A', quantity: '200 g' },
  { code: '2', product_name: 'creme fraiche', brands: 'Brand A, Other', quantity: '0.2 kg' },
  { code: '3', product_name: 'Creme fraiche', brands: 'Brand B', quantity: '200 g' },
  { code: '01', product_name: 'Other' },
  { code: '4' }, { code: '5' },
]);
ok(d.hidden === 2 && d.products.map((p) => p.code).join() === '1,3,4,5', 'dedupe ' + d.products.map((p) => p.code).join());
console.log(fail ? `${fail} FAILED` : 'ALL PASSED');
