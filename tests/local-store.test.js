// The phone-only JSON store used by household, shopping list and prices.
const { makeLoader, fakeFileSystem, checker, tick, baseMocks } = require('./_load');
const { check, done } = checker();

(async () => {
  {
    const fsx = fakeFileSystem();
    const { createLocalStore } = makeLoader(baseMocks(fsx.module))('lib/local-store.ts');
    const s = createLocalStore('things', [], (d) => (Array.isArray(d) ? d : []));
    await s.update((v) => [...v, 'a']);
    await tick();
    check('saves after the first change', fsx.disk.get('file:///docs/things.json') === '["a"]');
    check('temp file moved away', !fsx.disk.has('file:///docs/things.tmp.json'));
    const s2 = makeLoader(baseMocks(fsx.module))('lib/local-store.ts').createLocalStore('things', [], (d) => d);
    await s2.ensureLoaded();
    check('loads saved value', JSON.stringify(s2.get().value) === '["a"]' && s2.get().status === 'ready');
  }
  {
    const fsx = fakeFileSystem();
    fsx.disk.set('file:///docs/things.json', '["keep"]');
    fsx.disk.failReads = true;
    const s = makeLoader(baseMocks(fsx.module))('lib/local-store.ts').createLocalStore('things', [], (d) => d);
    await s.update((v) => [...v, 'b']);
    await tick();
    check('read error: status error', s.get().status === 'error');
    check('read error: saved file not overwritten', fsx.disk.get('file:///docs/things.json') === '["keep"]');
  }
  {
    const fsx = fakeFileSystem();
    fsx.disk.set('file:///docs/things.json', '{not json');
    const s = makeLoader(baseMocks(fsx.module))('lib/local-store.ts').createLocalStore('things', ['empty'], (d) => d);
    await s.ensureLoaded();
    check('unreadable JSON starts fresh', s.get().status === 'ready' && s.get().value[0] === 'empty');
  }
  done();
})();
