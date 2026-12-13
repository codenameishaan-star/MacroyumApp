const path = require('path');
const fs = require('fs');
const APP = require('path').resolve(__dirname,'..');
const ts = require(path.join(APP, 'node_modules/typescript'));
class LookupError extends Error { constructor(kind, m) { super(m); this.kind = kind; } }
let behaviour = {};
const calls = [];
const mocks = {
  '@/lib/open-food-facts': {
    LookupError,
    categoryPageUrl: (t) => `https://world.openfoodfacts.org/category/${t.replace(/^en:/, '')}`,
    searchByCategory: async (cat) => { calls.push('cat:' + cat); return behaviour['cat:' + cat]?.() ?? []; },
    searchByText: async (q) => { calls.push('text:' + q); return behaviour['text:' + q]?.() ?? []; },
  },
};
const cache = {};
function load(rel) {
  const file = path.join(APP, 'src', rel);
  if (cache[file]) return cache[file].exports;
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = { exports: {} };
  cache[file] = m;
  const req = (id) => mocks[id] ?? (id.startsWith('@/') ? load(id.slice(2) + '.ts') : require(id));
  new Function('require', 'module', 'exports', out)(req, m, m.exports);
  return m.exports;
}
const { findAlternatives } = load('lib/alternatives.ts');
const { tasteMatch } = load('lib/taste-match.ts');
let fails = 0;
const check = (l, ok, x = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${l}${x ? '  ' + x : ''}`); };

const scanned = {
  code: '1', product_name: 'Crunchy Roasted Edamame Sea Salt',
  categories_hierarchy: ['en:plant-based-foods', 'en:legumes', 'en:snacks', 'en:edamame'],
  categories_tags: ['en:plant-based-foods', 'en:legumes', 'en:snacks', 'en:edamame'],
  nutriments: { salt_100g: 1.6, sugars_100g: 7 },
};
const chickpeas = { code: '2', product_name: 'Crunchy Roasted Chickpeas Sea Salt', categories_tags: ['en:snacks', 'en:salty-snacks', 'en:chickpeas'], nutriments: { salt_100g: 1.5, sugars_100g: 3 } };
const sameCat = { code: '3', product_name: 'Crunchy Roasted Edamame Sea Salt Snack', categories_tags: ['en:snacks', 'en:edamame'], nutriments: { salt_100g: 1.6 } };
const never = () => false;

(async () => {
  // Broader match cap
  const broad = tasteMatch(scanned, chickpeas, { scannedNotes: [], candidateNotes: [], sameCategory: false });
  const same = tasteMatch(scanned, chickpeas, { scannedNotes: [], candidateNotes: [], sameCategory: true });
  check('broader match capped below close (74) and labelled broader', broad.score <= 74 && broad.broader && broad.level !== 'close', `${broad.score} ${broad.level}`);
  check('same traits in own category can be close', same.score >= 75 && same.level === 'close', `${same.score} ${same.level}`);

  // Tiers: category empty -> text -> broader
  behaviour = { 'text:roasted edamame': () => [sameCat], 'cat:en:salty-snacks': () => [chickpeas] };
  calls.length = 0;
  let r = await findAlternatives(scanned, never);
  check('searches category, then name search, then broader category', calls.join(' | ') === 'cat:en:edamame | text:roasted edamame | cat:en:salty-snacks', calls.join(' | '));
  check('name-search result in own category is not marked broader', r.candidates.find((c) => c.product.code === '3')?.sameCategory === true);
  check('broader-category result is marked as such', r.candidates.find((c) => c.product.code === '2')?.sameCategory === false && r.candidates.find((c) => c.product.code === '2')?.foundBy === 'broader');

  // Early stop when enough
  behaviour = { 'cat:en:edamame': () => [sameCat] };
  calls.length = 0;
  await findAlternatives(scanned, () => true);
  check('stops after first search when enough close matches', calls.length === 1, calls.join(' | '));

  // Rate limit mid-way keeps results
  behaviour = { 'cat:en:edamame': () => [sameCat], 'text:roasted edamame': () => { throw new LookupError('rate_limited', 'x'); } };
  calls.length = 0;
  r = await findAlternatives(scanned, never);
  check('rate limit on 2nd search keeps 1st results and stops', r.candidates.length === 1 && calls.length === 2 && r.steps[1].ok === false);

  // All fail -> throws
  behaviour = { 'cat:en:edamame': () => { throw new LookupError('offline', 'x'); }, 'text:roasted edamame': () => { throw new LookupError('offline', 'x'); }, 'cat:en:salty-snacks': () => { throw new LookupError('offline', 'x'); } };
  let threw = null;
  try { await findAlternatives(scanned, never); } catch (e) { threw = e; }
  check('every search failing reports the error (Try again)', threw?.kind === 'offline');

  // Nothing found -> suggestion data
  behaviour = {};
  r = await findAlternatives(scanned, never);
  check('no products -> suggestion with real category page + search', r.candidates.length === 0 && r.suggestion.categoryUrl === 'https://world.openfoodfacts.org/category/edamame' && r.suggestion.searchQuery === 'roasted edamame', JSON.stringify(r.suggestion));

  // Scanned product excluded; duplicate names skipped
  behaviour = { 'cat:en:edamame': () => [{ ...scanned, code: '9' }, sameCat, { ...sameCat, code: '4' }] };
  r = await findAlternatives(scanned, never);
  check('same product (other barcode) and duplicate names skipped', r.candidates.length === 1 && r.candidates[0].product.code === '3');

  // No name, no category -> no searches, suggestion only
  r = await findAlternatives({ code: '5' }, never);
  check('product with no name or category -> no searches, empty suggestion', r.steps.length === 0 && r.candidates.length === 0);

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
})();
