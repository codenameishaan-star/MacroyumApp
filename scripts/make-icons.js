// Draws Macroyum's app icons: a white leaf on mint. Run with `node scripts/make-icons.js`.
// Uses jimp-compact, which Expo's tools already install; edges are smoothed with 4x4 samples per pixel.
const path = require('path');
const Jimp = require('jimp-compact');

const OUT = path.resolve(__dirname, '../assets/images');
const MINT = [0x12, 0xa1, 0x74];
const MINT_LIGHT = [0x2f, 0xc2, 0x90];
const WHITE = [0xff, 0xff, 0xff];

// Leaf in its own frame: length 1 along y (tips at -0.5 and +0.5), a lens made of two circles.
// Half-width 0.275 at the middle: circles of radius R centred at x = ±D with R - D = 0.275 and R² - D² = 0.25.
const R = (0.275 + 0.25 / 0.275) / 2;
const D = R - 0.275;

/** 'leaf', 'vein' (cut out of the leaf) or null at a point in leaf units, y pointing to the stem. */
function leafAt(x, y) {
  const inLens = (x - D) ** 2 + y * y <= R * R && (x + D) ** 2 + y * y <= R * R;
  // The vein narrows towards the tip.
  const vein = y > -0.3 && y < 0.44 && Math.abs(x) <= 0.008 + 0.02 * ((y + 0.3) / 0.74);
  const stem = Math.abs(x) <= 0.03 && y >= 0.42 && y <= 0.62;
  if (stem) return 'leaf';
  if (inLens) return vein ? 'vein' : 'leaf';
  return null;
}

/**
 * Renders one icon. `leaf` is the leaf's length as a share of the icon; `bg` is a colour pair for a
 * top-left to bottom-right gradient, or null for transparent; `ink` is the leaf colour.
 */
async function draw(file, size, { leaf, bg, ink }) {
  const img = new Jimp(size, size, 0x00000000);
  const L = leaf * size;
  const c = size / 2;
  const N = 4;
  img.scan(0, 0, size, size, (px, py, i) => {
    let cover = 0;
    for (let sy = 0; sy < N; sy++) {
      for (let sx = 0; sx < N; sx++) {
        const u = (px + (sx + 0.5) / N - c) / L;
        const v = (py + (sy + 0.5) / N - c) / L;
        // Tilt 45°: the tip points to the top right, the stem to the bottom left.
        const x = (u + v) * Math.SQRT1_2;
        // +0.06 centres the leaf and stem together (they run from -0.5 to 0.62).
        const y = (v - u) * Math.SQRT1_2 + 0.06;
        if (L > 0 && leafAt(x, y) === 'leaf') cover++;
      }
    }
    const a = cover / (N * N);
    const t = (px + py) / (2 * size);
    const back = bg ? bg[0].map((ch, k) => Math.round(ch + (bg[1][k] - ch) * t)) : null;
    const d = img.bitmap.data;
    if (back) {
      for (let k = 0; k < 3; k++) d[i + k] = Math.round(back[k] * (1 - a) + ink[k] * a);
      d[i + 3] = 255;
    } else {
      for (let k = 0; k < 3; k++) d[i + k] = ink[k];
      d[i + 3] = Math.round(255 * a);
    }
  });
  await img.writeAsync(path.join(OUT, file));
  console.log('wrote', file, `${size}x${size}`);
}

(async () => {
  const mintBg = [MINT_LIGHT, MINT];
  await draw('icon.png', 1024, { leaf: 0.62, bg: mintBg, ink: WHITE });
  await draw('favicon.png', 48, { leaf: 0.66, bg: mintBg, ink: WHITE });
  // Android adaptive icon: the launcher may crop to a circle of 66% of the image, so the leaf stays inside it.
  await draw('android-icon-foreground.png', 512, { leaf: 0.44, bg: null, ink: WHITE });
  await draw('android-icon-background.png', 512, { leaf: 0, bg: mintBg, ink: WHITE });
  await draw('android-icon-monochrome.png', 432, { leaf: 0.44, bg: null, ink: WHITE });
  // Launch screen: a mint leaf on the white background.
  await draw('splash-icon.png', 400, { leaf: 0.9, bg: null, ink: MINT });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
