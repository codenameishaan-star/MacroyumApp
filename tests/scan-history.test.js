// Node test of src/lib/scan-history.ts with an in-memory stand-in for expo-file-system.
const path = require('path');
const fs = require('fs');
const Module = require('module');
const APP = require('path').resolve(__dirname,'..');
const ts = require(path.join(APP, 'node_modules/typescript'));

// ---- fake disk ----
const disk = new Map();
let failReads = false;
class FakeFile {
  constructor(dir, name) { this.uri = `${dir.uri}/${name}`; }
  get exists() { return disk.has(this.uri); }
  async text() { if (failReads) throw new Error('read failed'); return disk.get(this.uri); }
  create() { disk.set(this.uri, ''); }
  async write(s) { disk.set(this.uri, s); }
  async move(dest) { disk.set(dest.uri, disk.get(this.uri)); disk.delete(this.uri); }
}
const mocks = {
  'expo-file-system': { File: FakeFile, Paths: { document: { uri: 'file:///docs' } } },
  react: { useEffect() {}, useSyncExternalStore: (s, g) => g() },
  'react-native': { Platform: { OS: 'ios' } },
};

function loadFresh() {
  const cache = {};
  function load(file) {
    if (cache[file]) return cache[file].exports;
    const src = fs.readFileSync(file, 'utf8');
    const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const m = { exports: {} };
    cache[file] = m;
    const req = (id) => {
      if (mocks[id]) return mocks[id];
      if (id.startsWith('@/')) {
        const base = path.join(APP, 'src', id.slice(2));
        for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return load(base + ext);
      }
      return require(id);
    };
    new Function('require', 'module', 'exports', '__DEV__', out)(req, m, m.exports, true);
    return m.exports;
  }
  return load(path.join(APP, 'src/lib/scan-history.ts'));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (label, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? '  ' + extra : ''}`); };
const saved = () => { const t = disk.get('file:///docs/scan-history.json'); return t ? JSON.parse(t).records : null; };

(async () => {
  // Session 1
  let h = loadFresh();
  await h.ensureHistoryLoaded();
  check('empty history loads as ready', h.useScanHistory().status === 'ready' && h.useScanHistory().records.length === 0);

  const nutella = {
    product_name: 'Nutella', brands: 'Ferrero', image_front_small_url: 'https://images.example/n.jpg',
    categories_tags: ['en:sweet-spreads', 'en:hazelnut-spreads'],
    nutriscore_grade: 'e', nutriscore: { 2023: { score: 31, grade: 'e', nutriscore_computed: 1, nutriscore_applicable: 1, data: {} } },
  };
  const id1 = h.recordScan('3017620422003');
  const dup = h.recordScan('3017620422003'); // repeated camera read
  check('repeat read of same barcode is ignored', dup === id1 && h.useScanHistory().records.length === 1);
  h.markScanFound(id1, nutella);

  await sleep(5);
  const id2 = h.recordScan('0000000000000');
  h.markScanNotFound(id2);
  await sleep(5);
  const id3 = h.recordScan('5449000000996');
  h.markScanFound(id3, { product_name: '  ', brands: '', categories_tags: [] }); // blank fields
  await sleep(50);

  let recs = h.useScanHistory().records;
  check('newest first', recs.map((r) => r.id).join() === [id3, id2, id1].join());
  const n = recs.find((r) => r.id === id1);
  check('found record keeps real details', n.status === 'found' && n.name === 'Nutella' && n.brand === 'Ferrero' && n.imageUrl === 'https://images.example/n.jpg' && n.nutriScoreGrade === 'e' && n.macroyumScore === 38 && n.scoreKind === 'provisional', JSON.stringify(n));
  check('taste words only from categories', Array.isArray(n.tastes) && n.tastes.length > 0, JSON.stringify(n.tastes));
  const nf = recs.find((r) => r.id === id2);
  check('not-found record has only barcode + time', nf.status === 'not_found' && Object.keys(nf).sort().join() === 'barcode,id,scannedAt,status');
  const blank = recs.find((r) => r.id === id3);
  check('blank product fields are not stored', !('name' in blank) && !('brand' in blank) && !('imageUrl' in blank) && !('tastes' in blank), JSON.stringify(blank));
  check('saved to disk', saved()?.length === 3);
  check('temp file cleaned up', !disk.has('file:///docs/scan-history.tmp.json'));

  // Leave one lookup unfinished, then "restart the app"
  const id4 = h.recordScan('7622210449283');
  await sleep(20);

  // Session 2 (app reopened)
  h = loadFresh();
  check('starts in loading state', h.useScanHistory().status === 'loading');
  await h.ensureHistoryLoaded();
  recs = h.useScanHistory().records;
  check('history survives restart', recs.length === 4 && recs[0].id === id4, recs.map((r) => r.barcode).join());
  check('unfinished lookup becomes "lookup_failed" after restart', recs[0].status === 'lookup_failed');
  h.markScanFound(id4, { product_name: 'Oreo' });
  await sleep(20);
  check('retry fills the same record (no new one)', saved().length === 4 && saved()[0].name === 'Oreo');

  // Same barcode later (outside 5s window) is a new scan
  // (simulate by back-dating the newest record)
  // Session 3: unreadable/corrupt file
  disk.set('file:///docs/scan-history.json', '{not json');
  h = loadFresh();
  await h.ensureHistoryLoaded();
  check('corrupt file -> empty history, no crash', h.useScanHistory().status === 'ready' && h.useScanHistory().records.length === 0);

  // Session 4: read error must never overwrite saved data
  const good = JSON.stringify({ version: 1, records: [{ id: 'x', barcode: '123', scannedAt: new Date().toISOString(), status: 'not_found' }] });
  disk.set('file:///docs/scan-history.json', good);
  failReads = true;
  h = loadFresh();
  h.recordScan('999'); // scan while load fails
  await sleep(20);
  check('read error -> error state', h.useScanHistory().status === 'error');
  check('read error does not overwrite saved history', disk.get('file:///docs/scan-history.json') === good);
  failReads = false;
  h.reloadHistory();
  await sleep(20);
  recs = h.useScanHistory().records;
  check('after retry: saved + new scan merged', h.useScanHistory().status === 'ready' && recs.length === 2 && recs[0].barcode === '999' && saved().length === 2);

  console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
})();
