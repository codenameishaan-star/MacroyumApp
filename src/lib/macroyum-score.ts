import type { OffProduct } from '@/lib/open-food-facts';

/**
 * Macroyum Nutrition Score (0–100) — one method for every food.
 *
 * The app calculates Nutri-Score 2023 points itself, from per-100 g / 100 ml
 * values, using the published Nutri-Score 2023 point tables below (the same
 * system behind the official A–E letter). Each factor adds or removes points;
 * fewer points is a better nutrition profile. The table used depends on the
 * food type, so oils aren't judged like cereals and drinks aren't judged like
 * foods. The points are then rescaled with one fixed formula:
 *
 *   score = round(100 × (40 − points) / 55), clamped to 0–100
 *
 * Missing values are never treated as zero. Each value comes from the best
 * available source, in this order:
 *   1. listed — the product's own nutrition facts (Open Food Facts);
 *   2. ingredients — Open Food Facts' estimate from the ingredient list (CIQUAL food-composition table);
 *   3. generic — the typical (median) value of at least 5 products in the same
 *      specific category, used only when a matching category exists;
 *   4. missing — the factor's points become a range (best case to worst case),
 *      so the score is shown as a range and its confidence drops.
 *
 * A score is always produced. Its `kind` says how much to trust it:
 * calculated (all values known), estimate (some estimated, narrow range) or
 * provisional (wide range or unknown food type). Scores are only compared
 * between foods of the same type.
 */

export const SCORE_FORMULA = {
  best: -15,
  worst: 40,
  text: 'score = 100 × (40 − points) ÷ 55, rounded and kept between 0 and 100',
};

export type ProductType = 'general' | 'beverage' | 'cheese' | 'fats' | 'water';
export type InputId = 'energy' | 'sugars' | 'saturated_fat' | 'fat' | 'salt' | 'proteins' | 'fiber' | 'fvl' | 'sweeteners';
export type ValueSource = 'listed' | 'ingredients' | 'generic' | 'missing';

export type ScoreFactor = {
  id: string;
  label: string;
  /** Adds points (lowers the score) or removes points (raises it). */
  effect: 'adds' | 'removes';
  /** Points range; equal when the value is known. */
  min: number;
  max: number;
  maxPoints: number;
  value?: number;
  unit: string;
  source: ValueSource;
  /** Protein isn't counted for this food (Nutri-Score rule); 'maybe' when it depends on missing values. */
  notCounted?: boolean | 'maybe';
};

export type MacroyumScore = {
  /** Middle of the range. */
  score: number;
  min: number;
  max: number;
  pointsMin: number;
  pointsMax: number;
  productType: ProductType;
  /** Where the food type came from; 'assumed' means no category was listed. */
  typeSource: 'off' | 'category' | 'assumed';
  kind: 'calculated' | 'estimate' | 'provisional';
  confidence: 'high' | 'medium' | 'low';
  factors: ScoreFactor[];
  /** Values not available at all. */
  missing: string[];
  /** Values that were estimated (from ingredients or a generic category value). */
  estimated: string[];
  genericLabel?: string;
};

/** Typical values for a category, from real products (see `genericFromProducts`). */
export type GenericValues = { label: string; count: number; values: Partial<Record<InputId, number>> };

export type OfficialNutriScore =
  | { kind: 'grade'; grade: 'a' | 'b' | 'c' | 'd' | 'e' }
  | { kind: 'not_applicable' }
  | { kind: 'unavailable'; missing: string[] };

export function productTypeLabel(type: ProductType): string {
  switch (type) {
    case 'beverage':
      return 'Drink';
    case 'cheese':
      return 'Cheese';
    case 'fats':
      return 'Fats, oils, nuts and seeds';
    case 'water':
      return 'Water';
    default:
      return 'General food';
  }
}

export function pointsToScore(points: number): number {
  const { best, worst } = SCORE_FORMULA;
  const raw = (100 * (worst - points)) / (worst - best);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

// ---------- Nutri-Score 2023 point tables ----------
// A value earns one point for each threshold it is above (or the matching
// entry in `points`). A factor's maximum points is its weight.

type Component = {
  id: string;
  label: string;
  effect: 'adds' | 'removes';
  unit: string;
  thresholds: number[];
  points?: number[];
  /** Count a value exactly at a threshold (this table is "below N" rather than "up to N"). */
  inclusive?: boolean;
  /** Needs these inputs; `value` turns them into the compared amount. */
  inputs: InputId[];
  value: (v: Record<InputId, number>) => number;
};

const steps = (start: number, step: number, count: number) =>
  Array.from({ length: count }, (_, i) => Math.round((start + step * i) * 1000) / 1000);

const C = {
  energy: { id: 'energy', label: 'Energy', effect: 'adds', unit: 'kJ', inputs: ['energy'], value: (v) => v.energy, thresholds: steps(335, 335, 10) },
  sugars: { id: 'sugars', label: 'Sugars', effect: 'adds', unit: 'g', inputs: ['sugars'], value: (v) => v.sugars, thresholds: [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51] },
  satFat: { id: 'saturated_fat', label: 'Saturated fat', effect: 'adds', unit: 'g', inputs: ['saturated_fat'], value: (v) => v.saturated_fat, thresholds: steps(1, 1, 10) },
  salt: { id: 'salt', label: 'Salt', effect: 'adds', unit: 'g', inputs: ['salt'], value: (v) => v.salt, thresholds: steps(0.2, 0.2, 20) },
  proteins: { id: 'proteins', label: 'Protein', effect: 'removes', unit: 'g', inputs: ['proteins'], value: (v) => v.proteins, thresholds: [2.4, 4.8, 7.2, 9.6, 12, 14, 17] },
  fiber: { id: 'fiber', label: 'Fiber', effect: 'removes', unit: 'g', inputs: ['fiber'], value: (v) => v.fiber, thresholds: [3, 4.1, 5.2, 6.3, 7.4] },
  fvl: { id: 'fruits_vegetables_legumes', label: 'Fruit, vegetables & legumes', effect: 'removes', unit: '%', inputs: ['fvl'], value: (v) => v.fvl, thresholds: [40, 60, 80], points: [1, 2, 5] },
} satisfies Record<string, Component>;

const RULES: Record<Exclude<ProductType, 'water'>, { components: Component[]; proteinCutoff?: number }> = {
  // Protein isn't counted once unfavourable points reach the cutoff (never for cheese or drinks).
  general: { components: [C.energy, C.sugars, C.satFat, C.salt, C.proteins, C.fiber, C.fvl], proteinCutoff: 11 },
  cheese: { components: [C.energy, C.sugars, C.satFat, C.salt, C.proteins, C.fiber, C.fvl] },
  fats: {
    components: [
      { id: 'energy_from_saturated_fat', label: 'Energy from saturated fat', effect: 'adds', unit: 'kJ', inputs: ['saturated_fat'], value: (v) => v.saturated_fat * 37, thresholds: steps(120, 120, 10) },
      { id: 'saturated_fat_ratio', label: 'Saturated fat share of total fat', effect: 'adds', unit: '%', inputs: ['saturated_fat', 'fat'], value: (v) => (v.fat > 0 ? Math.round((10000 * v.saturated_fat) / v.fat) / 100 : 0), thresholds: [10, 16, 22, 28, 34, 40, 46, 52, 58, 64], inclusive: true },
      C.sugars,
      C.salt,
      C.proteins,
      C.fiber,
      C.fvl,
    ],
    proteinCutoff: 7,
  },
  beverage: {
    components: [
      { ...C.energy, thresholds: [30, 90, 150, 210, 240, 270, 300, 330, 360, 390] },
      { ...C.sugars, thresholds: [0.5, 2, 3.5, 5, 6, 7, 8, 9, 10, 11] },
      C.satFat,
      C.salt,
      { id: 'non_nutritive_sweeteners', label: 'Sweeteners', effect: 'adds', unit: '', inputs: ['sweeteners'], value: (v) => v.sweeteners, thresholds: [0], points: [4] },
      { ...C.proteins, thresholds: [1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3] },
      C.fiber,
      { ...C.fvl, points: [2, 4, 6] },
    ],
  },
};

function pointsFor(c: Component, value: number): number {
  const above = c.thresholds.filter((t) => (c.inclusive ? value >= t : value > t)).length;
  return c.points ? (above ? c.points[above - 1] : 0) : above;
}

const maxPointsOf = (c: Component) => (c.points ? c.points[c.points.length - 1] : c.thresholds.length);

// ---------- Reading the inputs ----------

const INPUT_LABEL: Record<InputId, string> = {
  energy: 'energy',
  sugars: 'sugars',
  saturated_fat: 'saturated fat',
  fat: 'total fat',
  salt: 'salt',
  proteins: 'protein',
  fiber: 'fiber',
  fvl: 'fruit, vegetable & legume content',
  sweeteners: 'sweetener information',
};

// Nutri-Score's list of non-nutritive sweeteners (E-numbers).
const SWEETENER = /^en:e9(50|51|52|54|55|57|59|60|61|62|69)/;

/** The product's own values (and Open Food Facts' analysis), per 100 g / 100 ml. */
function listedInputs(p: OffProduct): Partial<Record<InputId, number>> {
  const n = p.nutriments ?? {};
  const kcal = toNumber(n['energy-kcal_100g']);
  const sodium = toNumber(n['sodium_100g']);
  const out: Partial<Record<InputId, number>> = {
    energy: toNumber(n['energy-kj_100g']) ?? toNumber(n['energy_100g']) ?? (kcal !== undefined ? kcal * 4.184 : undefined),
    sugars: toNumber(n['sugars_100g']),
    saturated_fat: toNumber(n['saturated-fat_100g']),
    fat: toNumber(n['fat_100g']),
    salt: toNumber(n['salt_100g']) ?? (sodium !== undefined ? sodium * 2.5 : undefined),
    proteins: toNumber(n['proteins_100g']),
    fiber: toNumber(n['fiber_100g']),
    // The official calculation uses Open Food Facts' own figure here (estimated from ingredients
    // or set per category, e.g. olive oil counts as fruit), which it reports in its factor list.
    fvl:
      toNumber(n['fruits-vegetables-legumes_100g']) ??
      toNumber(p.nutriscore?.['2023']?.data?.components?.positive?.find((c) => c.id === 'fruits_vegetables_legumes')?.value) ??
      toNumber(n['fruits-vegetables-legumes-estimate-from-ingredients_100g']) ??
      ((p.misc_tags ?? []).includes('en:nutrition-no-fruits-vegetables-nuts') ? 0 : undefined),
  };
  if ((p.additives_tags ?? []).some((t) => SWEETENER.test(t))) out.sweeteners = 1;
  else if ((p.ingredients_tags ?? []).length > 0) out.sweeteners = 0;
  return out;
}

const ESTIMATED_KEYS: Partial<Record<InputId, string>> = {
  energy: 'energy-kj_100g',
  sugars: 'sugars_100g',
  saturated_fat: 'saturated-fat_100g',
  fat: 'fat_100g',
  salt: 'salt_100g',
  proteins: 'proteins_100g',
  fiber: 'fiber_100g',
};

function productTypeOf(p: OffProduct): { type: ProductType; source: MacroyumScore['typeSource'] } {
  const d = p.nutriscore?.['2023']?.data;
  const flag = (v: unknown) => toNumber(v) === 1;
  if (d && [d.is_water, d.is_beverage, d.is_cheese, d.is_fat_oil_nuts_seeds].some((v) => toNumber(v) !== undefined)) {
    const type: ProductType = flag(d.is_water)
      ? 'water'
      : flag(d.is_beverage)
        ? 'beverage'
        : flag(d.is_cheese)
          ? 'cheese'
          : flag(d.is_fat_oil_nuts_seeds)
            ? 'fats'
            : 'general';
    return { type, source: 'off' };
  }
  const cats = p.categories_tags ?? [];
  if (cats.length === 0) return { type: 'general', source: 'assumed' };
  const has = (...tags: string[]) => tags.some((t) => cats.includes(t));
  if (has('en:mineral-waters', 'en:spring-waters', 'en:natural-mineral-waters') && !has('en:flavored-waters')) {
    return { type: 'water', source: 'category' };
  }
  if (has('en:beverages')) return { type: 'beverage', source: 'category' };
  if (has('en:cheeses')) return { type: 'cheese', source: 'category' };
  if (has('en:fats', 'en:vegetable-oils', 'en:nuts', 'en:seeds', 'en:nut-butters')) return { type: 'fats', source: 'category' };
  return { type: 'general', source: 'category' };
}

// ---------- The score ----------

const RANK: Record<ValueSource, number> = { listed: 0, ingredients: 1, generic: 2, missing: 3 };

export function getMacroyumScore(product: OffProduct, generic?: GenericValues): MacroyumScore {
  const { type, source: typeSource } = productTypeOf(product);

  if (type === 'water') {
    const best = SCORE_FORMULA.best;
    return {
      score: 100, min: 100, max: 100, pointsMin: best, pointsMax: best, productType: 'water', typeSource,
      kind: 'calculated', confidence: 'high', factors: [], missing: [], estimated: [],
    };
  }

  const listed = listedInputs(product);
  const est = product.nutriments_estimated ?? {};
  const values = {} as Record<InputId, number>;
  const sources = {} as Record<InputId, ValueSource>;
  const read = (id: InputId) => {
    if (sources[id]) return;
    const key = ESTIMATED_KEYS[id];
    const fromIngredients = key ? toNumber(est[key]) : undefined;
    const fromGeneric = generic?.values[id];
    if (listed[id] !== undefined) [values[id], sources[id]] = [listed[id]!, 'listed'];
    else if (fromIngredients !== undefined) [values[id], sources[id]] = [fromIngredients, 'ingredients'];
    else if (fromGeneric !== undefined) [values[id], sources[id]] = [fromGeneric, 'generic'];
    else sources[id] = 'missing';
  };

  const rules = RULES[type];
  const isRedMeat = toNumber(product.nutriscore?.['2023']?.data?.is_red_meat_product) === 1;
  const factors: ScoreFactor[] = rules.components.map((c) => {
    c.inputs.forEach(read);
    const source = c.inputs.map((i) => sources[i]).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'listed' as ValueSource);
    // Nutri-Score caps protein at 2 points for red meat products.
    const maxPoints = c.id === 'proteins' && isRedMeat ? 2 : maxPointsOf(c);
    const base = { id: c.id, label: c.label, effect: c.effect, maxPoints, unit: c.unit, source };
    if (source === 'missing') return { ...base, min: 0, max: maxPoints };
    const value = c.value(values);
    const pts = Math.min(pointsFor(c, value), maxPoints);
    return { ...base, min: pts, max: pts, value };
  });

  const sum = (list: ScoreFactor[], pick: 'min' | 'max') => list.reduce((s, f) => s + f[pick], 0);
  const neg = factors.filter((f) => f.effect === 'adds');
  const pos = factors.filter((f) => f.effect === 'removes');
  const nMin = sum(neg, 'min');
  const nMax = sum(neg, 'max');
  const protein = factors.find((f) => f.id === 'proteins')!;
  const proteinCounted = (n: number) => rules.proteinCutoff === undefined || n < rules.proteinCutoff;
  // Best case: fewest unfavourable points and most favourable ones; worst case the opposite.
  const pointsMin = nMin - (sum(pos, 'max') - (proteinCounted(nMin) ? 0 : protein.max));
  const pointsMax = nMax - (sum(pos, 'min') - (proteinCounted(nMax) ? 0 : protein.min));
  protein.notCounted = !proteinCounted(nMin) ? true : !proteinCounted(nMax) ? 'maybe' : undefined;

  const min = pointsToScore(pointsMax);
  const max = pointsToScore(pointsMin);
  const usedInputs = [...new Set(rules.components.flatMap((c) => c.inputs))];
  const missing = usedInputs.filter((i) => sources[i] === 'missing').map((i) => INPUT_LABEL[i]);
  const estimated = usedInputs.filter((i) => sources[i] === 'ingredients' || sources[i] === 'generic').map((i) => INPUT_LABEL[i]);

  const confidence: MacroyumScore['confidence'] =
    max === min && estimated.length === 0 && typeSource !== 'assumed'
      ? 'high'
      : max - min <= 10 && typeSource !== 'assumed'
        ? 'medium'
        : 'low';

  return {
    score: pointsToScore((pointsMin + pointsMax) / 2),
    min,
    max,
    pointsMin,
    pointsMax,
    productType: type,
    typeSource,
    kind: confidence === 'high' ? 'calculated' : confidence === 'medium' ? 'estimate' : 'provisional',
    confidence,
    factors,
    missing,
    estimated,
    genericLabel: usedInputs.some((i) => sources[i] === 'generic') ? generic?.label : undefined,
  };
}

/**
 * Typical per-100 g values for a category: the median of each value across real
 * Open Food Facts products in that category, kept only when at least 5 products list it.
 */
export function genericFromProducts(label: string, products: OffProduct[]): GenericValues | undefined {
  const lists: Partial<Record<InputId, number[]>> = {};
  for (const p of products) {
    for (const [id, v] of Object.entries(listedInputs(p)) as [InputId, number | undefined][]) {
      if (v !== undefined && id !== 'sweeteners') (lists[id] ??= []).push(v);
    }
  }
  const values: Partial<Record<InputId, number>> = {};
  for (const [id, list] of Object.entries(lists) as [InputId, number[]][]) {
    if (list.length < 5) continue;
    const s = [...list].sort((a, b) => a - b);
    values[id] = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  }
  return Object.keys(values).length ? { label, count: products.length, values } : undefined;
}

// ---------- Official Nutri-Score (shown separately, exactly as listed) ----------

export function getOfficialNutriScore(product: OffProduct): OfficialNutriScore {
  const grade = gradeCandidates(product).find(isLetterGrade);
  if (grade) return { kind: 'grade', grade };
  if (toNumber(product.nutriscore?.['2023']?.data?.is_water) === 1 || gradeCandidates(product).some((g) => g === 'not-applicable')) {
    return { kind: 'not_applicable' };
  }
  return { kind: 'unavailable', missing: missingRatingInfo(product) };
}

const MISSING_NUTRIENT_NAMES: Record<string, string> = {
  energy: 'energy',
  fat: 'fat',
  'saturated-fat': 'saturated fat',
  sugars: 'sugars',
  sodium: 'salt (sodium)',
  salt: 'salt',
  proteins: 'protein',
  fiber: 'fiber',
};

/** What Open Food Facts says is missing for its official Nutri-Score, from its `misc_tags`. */
export function missingRatingInfo(product: OffProduct): string[] {
  const prefix = 'en:nutriscore-missing-nutrition-data-';
  const missing: string[] = [];
  for (const tag of product.misc_tags ?? []) {
    if (typeof tag !== 'string') continue;
    const key = tag.startsWith(prefix) ? tag.slice(prefix.length) : undefined;
    const item = tag === 'en:nutriscore-missing-category' ? 'food category' : key ? (MISSING_NUTRIENT_NAMES[key] ?? key.replace(/-/g, ' ')) : undefined;
    if (item && !missing.includes(item)) missing.push(item);
  }
  return missing;
}

export function describeMissing(missing: string[]): string {
  return missing.length > 0
    ? `Open Food Facts is missing: ${missing.join(', ')}.`
    : 'Open Food Facts doesn’t list an official Nutri-Score for this product, or which information is missing.';
}

// ---------- Helpers ----------

type LetterGrade = 'a' | 'b' | 'c' | 'd' | 'e';

function normalizeGrade(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : undefined;
}

function isLetterGrade(value: string | undefined): value is LetterGrade {
  return value !== undefined && /^[a-e]$/.test(value);
}

function gradeCandidates(product: OffProduct): (string | undefined)[] {
  return [
    normalizeGrade(product.nutriscore_grade),
    normalizeGrade(product.nutriscore?.['2023']?.grade),
    normalizeGrade(product.nutrition_grades),
  ];
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}
