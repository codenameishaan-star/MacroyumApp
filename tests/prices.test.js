// Prices the user entered: parsing, currency from region, and what a price works out to.
const { makeLoader, fakeFileSystem, checker, tick, baseMocks } = require('./_load');
const { check, done } = checker();
const fsx = fakeFileSystem();
const P = makeLoader(baseMocks(fsx.module))('lib/prices.ts');
const near = (a, b) => a !== undefined && Math.abs(a - b) < 1e-9;

(async () => {
  check('parses 3.49', P.parseAmount('3.49') === 3.49);
  check('parses comma 3,49', P.parseAmount(' 3,49 ') === 3.49);
  check('rejects 0, negatives, text, 3 decimals, huge', [ '0', '-1', 'abc', '3.499', '1e3', '', '100001' ].every((t) => P.parseAmount(t) === undefined));

  check('en-US is USD', P.currencyForLocale('en-US') === 'USD');
  check('fr_FR is EUR', P.currencyForLocale('fr_FR') === 'EUR');
  check('en-GB is GBP', P.currencyForLocale('en-GB') === 'GBP');
  check('unknown region asks the user', P.currencyForLocale('en-KE') === undefined && P.currencyForLocale('en') === undefined && P.currencyForLocale(undefined) === undefined);
  check('every table currency can be picked', ['USD', 'EUR', 'GBP', 'INR', 'JPY'].every((c) => P.CURRENCIES.includes(c)));

  const price = { amount: 4, currency: 'USD', paidOn: '2026-12-01T00:00:00Z' };
  const nutella = { product_quantity: 400, quantity: '400 g', nutriments: { proteins_100g: 6.3, 'energy-kcal_100g': 539 } };
  const v = P.valueOf(price, nutella);
  check('per 100 g = 4 / 400 * 100 = 1', near(v.per100, 1) && v.unit === 'g');
  check('per 10 g protein = 4 / 25.2 * 10', near(v.per10gProtein, (4 / 25.2) * 10));
  check('per 100 kcal = 4 / 2156 * 100', near(v.per100kcal, (4 / 2156) * 100));
  check('string pack size is read', near(P.valueOf(price, { ...nutella, product_quantity: '400' }).per100, 1));
  const noSize = P.valueOf(price, { nutriments: nutella.nutriments });
  check('no pack size: price per pack only', noSize.per100 === undefined && noSize.per10gProtein === undefined && noSize.per100kcal === undefined);
  const noProtein = P.valueOf(price, { product_quantity: 400, nutriments: {} });
  check('missing protein/kcal: not shown, never 0', noProtein.per100 !== undefined && noProtein.per10gProtein === undefined && noProtein.per100kcal === undefined);
  check('zero protein is not divided by', P.valueOf(price, { product_quantity: 400, nutriments: { proteins_100g: 0 } }).per10gProtein === undefined);
  check('liquids use ml', P.valueOf(price, { product_quantity: 1000, product_quantity_unit: 'ml' }).unit === 'ml');
  check('unknown basis says g or ml', P.valueOf(price, { product_quantity: 1000 }).unit === 'g or ml');

  const parsed = P.parsePrices({ currency: 'usd', prices: { '3017620422003': price, abc: price, '12345678': { amount: -2, currency: 'USD', paidOn: price.paidOn }, '87654321': { amount: 2, currency: 'US', paidOn: price.paidOn } } });
  check('parsing keeps only valid prices', Object.keys(parsed.prices).join() === '3017620422003');
  check('bad currency code dropped', parsed.currency === undefined);

  await P.savePrice('3017620422003', 4, 'EUR');
  await tick();
  const saved = JSON.parse(fsx.disk.get('file:///docs/prices.json'));
  check('saves price and remembers currency', saved.prices['3017620422003'].amount === 4 && saved.currency === 'EUR');
  await P.removePrice('3017620422003');
  await tick();
  check('remove deletes it', !JSON.parse(fsx.disk.get('file:///docs/prices.json')).prices['3017620422003']);
  done();
})();
