// Shopping list: adding, ticking a scanned product, undo, limits and saved-data parsing.
const { makeLoader, fakeFileSystem, checker, tick, baseMocks } = require('./_load');
const { check, done } = checker();
const fsx = fakeFileSystem();
const L = makeLoader(baseMocks(fsx.module))('lib/shopping-list.ts');

(async () => {
  let s = { items: [] };
  s = L.withItem(s, '  Oat   milk ');
  check('adds a trimmed item, open', s.items.length === 1 && s.items[0].name === 'Oat milk' && !s.items[0].done);
  s = L.withItem(s, 'Nutella', '3017620422003');
  s = L.withItem(s, 'Nutella again', '3017620422003');
  check('same open product not added twice', s.items.filter((i) => i.barcode === '3017620422003').length === 1);
  check('newest first', s.items[0].name === 'Nutella');
  check('blank name ignored', L.withItem(s, '   ') === s);
  const item = L.openItemFor(s, '3017620422003');
  s = L.withDone(s, item.id, true);
  check('ticked item is no longer open', !L.openItemFor(s, '3017620422003'));
  s = L.withItem(s, 'Nutella', '3017620422003');
  check('can re-add a product once its earlier item is ticked', s.items.filter((i) => i.barcode === '3017620422003').length === 2);
  let full = { items: [] };
  for (let i = 0; i < L.MAX_ITEMS + 5; i++) full = L.withItem(full, `x${i}`);
  check(`at most ${L.MAX_ITEMS} items`, full.items.length === L.MAX_ITEMS);

  const parsed = L.parseItems({ items: [{ id: 'a', name: 'Milk', addedAt: '2026-12-01T10:00:00Z', barcode: 'abc', done: 'yes' }, { id: 'b', name: '', addedAt: '2026-12-01' }, { id: 'c', name: 'Eggs', addedAt: 'never' }] });
  check('parsing drops bad items, bad barcodes and non-boolean done', parsed.length === 1 && !parsed[0].barcode && parsed[0].done === false);

  // Store: scan ticks, undo restores.
  await L.addItem('Nutella', '3017620422003');
  const id = await L.tickScanned('3017620422003');
  await tick();
  let saved = JSON.parse(fsx.disk.get('file:///docs/shopping-list.json'));
  check('scan ticks the open item', typeof id === 'string' && saved.items[0].done === true);
  check('scan of something not on the list does nothing', (await L.tickScanned('0000000000000')) === undefined);
  await L.setDone(id, false);
  await tick();
  saved = JSON.parse(fsx.disk.get('file:///docs/shopping-list.json'));
  check('undo reopens it', saved.items[0].done === false);
  await L.setDone(id, true);
  await L.clearDone();
  await tick();
  check('clear ticked removes done items', JSON.parse(fsx.disk.get('file:///docs/shopping-list.json')).items.length === 0);
  done();
})();
