// Runs every offline test (no network). `npm test`; add `-- --live` to also run tests that call Open Food Facts.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pick = (dir) => fs.readdirSync(dir).filter((f) => /\.(test|live)\.m?js$/.test(f)).map((f) => path.join(dir, f));
const files = [...pick(__dirname), ...(process.argv.includes('--live') ? pick(path.join(__dirname, 'live')) : [])];

let failed = 0;
for (const file of files) {
  const r = spawnSync(process.execPath, [file], { cwd: root, encoding: 'utf8' });
  const out = `${r.stdout}${r.stderr}`;
  const ok = r.status === 0 && out.includes('ALL PASSED');
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${path.relative(root, file)}`);
  if (!ok) console.log(out.split('\n').filter((l) => /FAIL|Error|error/.test(l)).slice(0, 10).join('\n'));
}
console.log(failed ? `${failed} of ${files.length} test files failed` : `All ${files.length} test files passed`);
process.exit(failed ? 1 : 0);
