// Household members: saved-data parsing and per-person checks.
const { makeLoader, fakeFileSystem, checker, tick, baseMocks } = require('./_load');
const { check, done } = checker();
const fsx = fakeFileSystem();
const H = makeLoader(baseMocks(fsx.module))('lib/household.ts');

(async () => {
  const parsed = H.parseMembers({
    members: [
      { id: 'a', name: '  Sam  ', diet: { allergens: ['en:milk', 'en:made-up', 5], customAvoid: ['Pork', 'Pork', ''], vegan: 'yes' } },
      { id: 'b', name: '' },
      { name: 'No id' },
      ...Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, name: `P${i}` })),
    ],
  });
  check('trims names, drops blank names and missing ids', parsed[0].name === 'Sam' && !parsed.some((m) => m.id === 'b' || m.name === 'No id'));
  check('keeps only known allergen tags', JSON.stringify(parsed[0].diet.allergens) === '["en:milk"]');
  check('dedupes and drops empty foods', JSON.stringify(parsed[0].diet.customAvoid) === '["Pork"]');
  check('non-boolean vegan is false', parsed[0].diet.vegan === false);
  check(`at most ${H.MAX_MEMBERS} members`, parsed.length === H.MAX_MEMBERS);
  check('garbage file gives no members', H.parseMembers('nope').length === 0 && H.parseMembers(null).length === 0);

  const sam = { id: 'a', name: 'Sam', diet: { vegetarian: false, vegan: false, allergens: ['en:milk'], customAvoid: [] } };
  const mia = { id: 'b', name: 'Mia', diet: { vegetarian: false, vegan: false, allergens: ['en:nuts'], customAvoid: [] } };
  const choc = { ingredients_tags: ['en:sugar', 'en:milk'], allergens_tags: ['en:milk'], traces_tags: ['en:nuts'] };
  check('listed allergen is a conflict', H.memberCheck(choc, sam).level === 'conflict');
  check('trace is a caution', H.memberCheck(choc, mia).level === 'caution' && /may contain/.test(H.memberCheck(choc, mia).lines[0]));
  const plain = { ingredients_tags: ['en:oats'], allergens_tags: [] };
  check('clear product says no listed conflicts', H.memberCheck(plain, sam).level === 'ok' && /No/.test(H.memberCheck(plain, sam).lines[0]));
  check('no ingredients listed is unknown, never ok', H.memberCheck({}, sam).level === 'unknown');
  check('hasRules false for empty diet', !H.hasRules({ vegetarian: false, vegan: false, allergens: [], customAvoid: [] }));

  await H.saveMember({ name: 'Sam', diet: sam.diet });
  await tick();
  const saved = JSON.parse(fsx.disk.get('file:///docs/household.json'));
  check('saves a new member with an id', saved.members.length === 1 && typeof saved.members[0].id === 'string');
  await H.saveMember({ ...saved.members[0], name: 'Samuel' });
  await H.removeMember('nope');
  await tick();
  const again = JSON.parse(fsx.disk.get('file:///docs/household.json'));
  check('editing keeps one member', again.members.length === 1 && again.members[0].name === 'Samuel');
  await H.removeMember(again.members[0].id);
  await tick();
  check('remove deletes', JSON.parse(fsx.disk.get('file:///docs/household.json')).members.length === 0);
  done();
})();
