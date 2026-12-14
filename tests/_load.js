// Shared loader for the newer tests: transpiles src/*.ts(x) with TypeScript and runs it with mocked modules.
// Not a test itself (run-all.js only picks *.test.js).
const fs = require('fs');
const path = require('path');
const APP = path.resolve(__dirname, '..');
const ts = require(path.join(APP, 'node_modules/typescript'));
globalThis.__DEV__ = true;

/** Fake expo-file-system on an in-memory disk. `disk.failReads = true` makes reads throw. */
function fakeFileSystem() {
  const disk = new Map();
  disk.failReads = false;
  class File {
    constructor(dir, name) { this.uri = `${dir.uri}/${name}`; }
    get exists() { return disk.has(this.uri); }
    async text() { if (disk.failReads) throw new Error('read failed'); return disk.get(this.uri); }
    create() { disk.set(this.uri, ''); }
    async write(s) { disk.set(this.uri, s); }
    async move(dest) { disk.set(dest.uri, disk.get(this.uri)); disk.delete(this.uri); }
  }
  return { disk, module: { File, Paths: { document: { uri: 'file:///docs' } } } };
}

function makeLoader(mocks = {}) {
  const cache = {};
  function load(file) {
    if (!path.isAbsolute(file)) file = path.join(APP, 'src', file);
    if (cache[file]) return cache[file].exports;
    const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const m = { exports: {} };
    cache[file] = m;
    const req = (id) => {
      if (mocks[id]) return mocks[id];
      if (id.endsWith('.css')) return {};
      if (id.startsWith('@/')) {
        const base = path.join(APP, 'src', id.slice(2));
        for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return load(base + ext);
      }
      return require(id);
    };
    new Function('require', 'module', 'exports', out)(req, m, m.exports);
    return m.exports;
  }
  return load;
}

function checker() {
  let fails = 0;
  const check = (label, ok, extra = '') => {
    if (!ok) fails++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? '  ' + extra : ''}`);
  };
  const done = () => {
    console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
    process.exit(fails ? 1 : 0);
  };
  return { check, done };
}

const tick = () => new Promise((r) => setTimeout(r, 5));
const baseMocks = (fsModule) => ({
  'expo-file-system': fsModule,
  react: { useEffect() {}, useSyncExternalStore: (s, g) => g(), useMemo: (f) => f(), useState: (v) => [v, () => {}] },
  'react-native': { Platform: { OS: 'ios' }, StyleSheet: { create: (x) => x } },
});

module.exports = { APP, makeLoader, fakeFileSystem, checker, tick, baseMocks };
