// Contrast of every text/background pair the white and mint palette is used for (WCAG 2.x formula).
// Normal text needs 4.5:1. Large bold text (19pt+ bold), icons and input underlines need 3:1.
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.resolve(__dirname, '../src/constants/macroyum-palette.ts'), 'utf8');
const body = src.match(/const Light = (\{[\s\S]*?\}) as const;/);
if (!body) throw new Error('Light palette not found in macroyum-palette.ts');
const P = new Function(`return ${body[1]}`)();

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

let fail = 0;
const check = (fg, bg, min, where) => {
  const r = ratio(P[fg], P[bg]);
  if (r >= min) console.log('PASS', `${fg} on ${bg} ${r.toFixed(2)}:1 (${where})`);
  else (fail++, console.log('FAIL', `${fg} on ${bg} ${r.toFixed(2)}:1, needs ${min}:1 (${where})`));
};

// Normal-size text.
for (const bg of ['background', 'card', 'chip']) {
  check('text', bg, 4.5, 'body text');
  check('textSecondary', bg, 4.5, 'secondary text');
  check('brandText', bg, 4.5, 'links and brand text');
}
check('chipText', 'chip', 4.5, 'chips');
check('text', 'mintSoft', 4.5, 'text on pale mint');
check('onMintSoft', 'mintSoft', 4.5, 'selected chips, tags, banners, badges');
check('errorText', 'errorBackground', 4.5, 'errors');
check('errorText', 'card', 4.5, 'field errors');
check('successText', 'successBackground', 4.5, 'success notes');

// Large bold text and icons only.
check('onPrimary', 'primary', 3, 'mint buttons: 19pt bold labels and icons');
check('primary', 'background', 3, 'mint icons and focus lines on white');
check('fieldLine', 'background', 3, 'input underline');

if (fail) {
  console.log(`${fail} contrast check(s) failed`);
  process.exit(1);
}
console.log('ALL PASSED');
