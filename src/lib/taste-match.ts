import type { OffProduct } from '@/lib/open-food-facts';

/**
 * Taste profiles and the Taste match (estimate).
 *
 * A taste profile is built only from what the product data (or the user's own
 * notes) actually says:
 *   • descriptive words in the product name ("roasted", "sea salt", "crunchy"…)
 *   • category tags ("snacks", "crisps", "canned-…", "frozen-…", "sweet-spreads"…)
 *   • a few telling ingredients (chili, cocoa, vinegar, cheese, garlic…)
 *   • salt and sugar per 100 g → saltiness and sweetness levels
 *   • the user's own taste notes
 *
 * Sharing a food group, an ingredient (like "soy bean") or a nutrition profile
 * is NOT treated as tasting alike. Nothing is guessed: missing data lowers the
 * score and the confidence, and the match is labelled as an estimate.
 */

export type Dimension = 'flavor' | 'seasoning' | 'texture' | 'preparation';

export type TraitId =
  | 'salty'
  | 'sweet'
  | 'tangy'
  | 'chocolate'
  | 'spicy'
  | 'smoky'
  | 'cheesy'
  | 'garlic'
  | 'onion'
  | 'herb'
  | 'ranch'
  | 'soy'
  | 'pepper'
  | 'crunchy'
  | 'creamy'
  | 'roasted'
  | 'fried'
  | 'baked'
  | 'snack'
  | 'canned'
  | 'frozen';

const TRAIT_INFO: Record<TraitId, { label: string; dimension: Dimension }> = {
  salty: { label: 'Salty', dimension: 'flavor' },
  sweet: { label: 'Sweet', dimension: 'flavor' },
  tangy: { label: 'Tangy', dimension: 'flavor' },
  chocolate: { label: 'Chocolate', dimension: 'flavor' },
  spicy: { label: 'Spicy', dimension: 'seasoning' },
  smoky: { label: 'Smoky', dimension: 'seasoning' },
  cheesy: { label: 'Cheesy', dimension: 'seasoning' },
  garlic: { label: 'Garlic', dimension: 'seasoning' },
  onion: { label: 'Onion', dimension: 'seasoning' },
  herb: { label: 'Herb', dimension: 'seasoning' },
  ranch: { label: 'Ranch', dimension: 'seasoning' },
  soy: { label: 'Soy sauce / teriyaki', dimension: 'seasoning' },
  pepper: { label: 'Black pepper', dimension: 'seasoning' },
  crunchy: { label: 'Crunchy', dimension: 'texture' },
  creamy: { label: 'Creamy', dimension: 'texture' },
  roasted: { label: 'Roasted', dimension: 'preparation' },
  fried: { label: 'Fried', dimension: 'preparation' },
  baked: { label: 'Baked', dimension: 'preparation' },
  snack: { label: 'Snack', dimension: 'preparation' },
  canned: { label: 'Canned', dimension: 'preparation' },
  frozen: { label: 'Frozen', dimension: 'preparation' },
};

export const TRAIT_LABELS = Object.fromEntries(Object.entries(TRAIT_INFO).map(([id, info]) => [id, info.label])) as Record<TraitId, string>;

export type TasteTrait = {
  id: TraitId;
  label: string;
  dimension: Dimension;
  /** Where it came from, e.g. 'Product name: “sea salt”', 'Category: Snacks'. */
  sources: string[];
  /** True if stated in name, category, ingredients or the user's notes; false if only inferred from nutrients. */
  stated: boolean;
};

export type Level = 'low' | 'medium' | 'high';
export type IntensityLevel = { level: Level; grams: number };

export type TasteProfile = {
  traits: TasteTrait[];
  /** From salt per 100 g, when listed. */
  saltiness?: IntensityLevel;
  /** From sugars per 100 g, when listed. */
  sweetness?: IntensityLevel;
};

// ---------- Reading the profile from product data ----------

/** Lowercase and strip accents so "Grillées" matches "grillees". */
function fold(text: string): string {
  const map: Record<string, string> = {
    à: 'a', á: 'a', â: 'a', ä: 'a', ã: 'a', å: 'a', ç: 'c', è: 'e', é: 'e', ê: 'e', ë: 'e',
    ì: 'i', í: 'i', î: 'i', ï: 'i', ñ: 'n', ò: 'o', ó: 'o', ô: 'o', ö: 'o', õ: 'o',
    ù: 'u', ú: 'u', û: 'u', ü: 'u', ß: 'ss', œ: 'oe', æ: 'ae',
  };
  return text.toLowerCase().replace(/[^\x00-\x7f]/g, (ch) => map[ch] ?? ch);
}

function productNameText(product: OffProduct): string {
  return fold(`${product.product_name ?? ''} ${product.product_name_en ?? ''}`.trim());
}

// Words in product names (English plus common French/Spanish/German/Italian/Dutch forms).
const NAME_WORDS: { id: TraitId; pattern: RegExp }[] = [
  { id: 'salty', pattern: /\b(salt|salted|salty|sea salt|sel|salee|salees|salados?|con sal|sal marina|gesalzen|meersalz|salat[oi]|sale marino|gezouten|zeezout)\b/ },
  { id: 'sweet', pattern: /\b(sweet|sweetened|honey|caramel|caramelized|maple|candied|glazed|sucree?s?|dulce|suss|miel)\b/ },
  { id: 'tangy', pattern: /\b(vinegar|tangy|sour|vinaigre|vinagre|essig)\b/ },
  { id: 'chocolate', pattern: /\b(chocolate|choc|cocoa|chocolat|schoko|cioccolato)\b/ },
  { id: 'spicy', pattern: /\b(spicy|chili|chilli|jalapeno|wasabi|sriracha|cayenne|habanero|peri[- ]peri|hot(?! (chocolate|dog|cocoa|drink))|epicee?s?|piment|picante|scharf|piccante)\b/ },
  { id: 'smoky', pattern: /\b(smoked|smoky|smokey|bbq|barbecue|fumee?s?|ahumados?|gerauchert)\b/ },
  { id: 'cheesy', pattern: /\b(cheese|cheesy|cheddar|parmesan|fromage|queso|kase|formaggio)\b/ },
  { id: 'garlic', pattern: /\b(garlic|ail|ajo|knoblauch|aglio)\b/ },
  { id: 'onion', pattern: /\b(onions?|oignons?|cebolla|zwiebel|cipolla)\b/ },
  { id: 'herb', pattern: /\b(herbs?|herby|fines herbes|rosemary|thyme|basil|oregano|dill|hierbas|krauter|erbe)\b/ },
  { id: 'ranch', pattern: /\branch\b/ },
  { id: 'soy', pattern: /\b(teriyaki|soy sauce|shoyu|tamari)\b/ },
  { id: 'pepper', pattern: /\b(black pepper|salt (and|&) pepper|sel (et|&) poivre|poivre|pimienta negra)\b/ },
  { id: 'crunchy', pattern: /\b(crunchy|crunch|crispy|crisps?|chips|crackers?|puffs?|croustillante?s?|craquante?s?|crujientes?|knusprig|croccanti?e?)\b/ },
  { id: 'creamy', pattern: /\b(creamy|cremeuse?|cremosos?|cremig)\b/ },
  { id: 'roasted', pattern: /\b(roasted|roast|toasted|grilled|grillee?s?|tostados?|torrat|gerostet|tostat[oi]|geroosterd)\b/ },
  { id: 'fried', pattern: /\b(fried|frite?s?|fritos?|frittiert)\b/ },
  { id: 'baked', pattern: /\b(baked|oven[- ]baked|au four|horneados?|gebacken|al forno)\b/ },
  { id: 'snack', pattern: /\bsnacks?\b/ },
  { id: 'canned', pattern: /\b(canned|in brine|en conserve|en conserva)\b/ },
  { id: 'frozen', pattern: /\b(frozen|surgele(e)?s?|congelad[oa]s?|tiefgekuhlt)\b/ },
];

// Wording that rules a trait out ("unsalted", "no added sugar").
const NOT_SALTY = /\b(unsalted|no salt|no added salt|salt free|low salt|reduced salt|sans sel|sin sal|ohne salz|senza sale)\b/;
const NOT_SWEET = /\b(unsweetened|no sugar|no added sugar|sugar free|sans sucre|sin azucar|zuckerfrei|senza zucchero)\b/;

// English category tags (without "en:").
const CATEGORY_RULES: { id: TraitId; test: (cat: string) => boolean }[] = [
  { id: 'salty', test: (c) => /\b(salty|salted)\b/.test(c.replace(/-/g, ' ')) },
  { id: 'sweet', test: (c) => /\b(sweet|sweetened|confectioneries|candies)\b/.test(c.replace(/-/g, ' ')) },
  { id: 'spicy', test: (c) => /\bspicy\b/.test(c.replace(/-/g, ' ')) },
  { id: 'cheesy', test: (c) => c === 'cheeses' },
  { id: 'chocolate', test: (c) => /(^|-)(chocolates?|cocoa)(-|$)/.test(c) && !c.includes('chip-cookies') },
  {
    id: 'crunchy',
    test: (c) => /(^|-)(crisps|chips|crackers|popcorn|pretzels|puffed|crispbreads?)(-|$)/.test(c) && !/(chocolate|fries)/.test(c),
  },
  {
    id: 'creamy',
    test: (c) =>
      /(^|-)(yogurts?|spreads|nut-butters|peanut-butters|hummus|dips|ice-creams?|puddings|cream-cheeses|creams)(-|$)/.test(c),
  },
  { id: 'roasted', test: (c) => /(^|-)(roasted|toasted)(-|$)/.test(c) },
  { id: 'fried', test: (c) => /(^|-)fried(-|$)/.test(c) },
  { id: 'snack', test: (c) => /(^|-)snacks?(-|$)/.test(c) || c === 'appetizers' },
  { id: 'canned', test: (c) => c.startsWith('canned-') },
  { id: 'frozen', test: (c) => c.startsWith('frozen-') },
];

const INGREDIENT_RULES: { id: TraitId; test: (ing: string) => boolean }[] = [
  { id: 'spicy', test: (i) => /(chili|chilli|jalapeno|cayenne|wasabi|habanero|hot-sauce|sriracha)/.test(i) },
  { id: 'tangy', test: (i) => /vinegar/.test(i) },
  { id: 'cheesy', test: (i) => /(^|-)(cheese|cheddar|parmesan)(-|$)/.test(i) },
  { id: 'smoky', test: (i) => /(smoke-flavouring|smoked)/.test(i) },
  { id: 'garlic', test: (i) => /^(garlic|garlic-powder|dried-garlic)$/.test(i) },
  { id: 'onion', test: (i) => /^(onion|onion-powder|dried-onion)$/.test(i) },
  { id: 'soy', test: (i) => /^(soy-sauce|teriyaki-sauce|tamari)$/.test(i) },
  { id: 'chocolate', test: (i) => /^(cocoa|cocoa-powder|fat-reduced-cocoa-powder|chocolate|cocoa-mass|dark-chocolate|milk-chocolate)$/.test(i) },
];

// UK front-of-pack thresholds per 100 g (low / high).
const SALT_LOW_G = 0.3;
const SALT_HIGH_G = 1.5;
const SUGAR_LOW_G = 5;
const SUGAR_HIGH_G = 22.5;

function toNumber(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

function levelOf(grams: number, low: number, high: number): Level {
  return grams >= high ? 'high' : grams <= low ? 'low' : 'medium';
}

export function humanizeTag(tag: string): string {
  const words = tag.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatGrams(n: number) {
  return n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
}

/** The product's taste profile from its data (plus the user's notes, if given). */
export function tasteProfile(product: OffProduct, notes: readonly string[] = []): TasteProfile {
  const found = new Map<TraitId, { sources: string[]; stated: boolean }>();
  const add = (id: TraitId, source: string, stated: boolean) => {
    const entry = found.get(id) ?? { sources: [], stated: false };
    if (!entry.sources.includes(source)) entry.sources.push(source);
    entry.stated = entry.stated || stated;
    found.set(id, entry);
  };

  const name = productNameText(product);
  const notSalty = NOT_SALTY.test(name);
  const notSweet = NOT_SWEET.test(name);

  if (name) {
    for (const { id, pattern } of NAME_WORDS) {
      if ((id === 'salty' && notSalty) || (id === 'sweet' && notSweet)) continue;
      const match = name.match(pattern);
      if (match) add(id, `Product name: “${match[0]}”`, true);
    }
  }

  // Some crisps are wrongly filed under "Cheeses" in Open Food Facts; don't call
  // them cheesy unless the name or ingredients say so.
  const isCrispSnack = (product.categories_tags ?? []).some((t) => /^en:(.*-)?(crisps|chips)(-.*)?$/.test(t));

  for (const tag of product.categories_tags ?? []) {
    if (!/^en:[a-z0-9-]+$/.test(tag)) continue;
    const cat = tag.slice(3);
    for (const { id, test } of CATEGORY_RULES) {
      if ((id === 'salty' && notSalty) || (id === 'sweet' && notSweet)) continue;
      if (id === 'cheesy' && isCrispSnack) continue;
      if (test(cat)) add(id, `Category: ${humanizeTag(tag)}`, true);
    }
  }

  for (const tag of product.ingredients_tags ?? []) {
    if (!/^en:[a-z0-9-]+$/.test(tag)) continue;
    const ing = tag.slice(3);
    for (const { id, test } of INGREDIENT_RULES) {
      if (test(ing)) add(id, `Ingredient: ${humanizeTag(tag).toLowerCase()}`, true);
    }
  }

  const salt = toNumber(product.nutriments?.salt_100g);
  const sugar = toNumber(product.nutriments?.sugars_100g);
  if (salt !== undefined && salt >= SALT_HIGH_G && !notSalty) add('salty', `Salt ${formatGrams(salt)} g per 100 g`, false);
  if (sugar !== undefined && sugar >= SUGAR_HIGH_G && !notSweet) add('sweet', `Sugar ${formatGrams(sugar)} g per 100 g`, false);

  for (const note of notes) {
    const id = note.toLowerCase() as TraitId;
    if (id in TRAIT_INFO) add(id, 'Your note', true);
  }

  return {
    traits: [...found].map(([id, entry]) => ({ id, ...TRAIT_INFO[id], ...entry })),
    saltiness: salt !== undefined ? { level: levelOf(salt, SALT_LOW_G, SALT_HIGH_G), grams: salt } : undefined,
    sweetness: sugar !== undefined ? { level: levelOf(sugar, SUGAR_LOW_G, SUGAR_HIGH_G), grams: sugar } : undefined,
  };
}

/** Just the traits (used by saved scans and the "taste of the scanned product" card). */
export function tasteTraits(product: OffProduct, notes: readonly string[] = []): TasteTrait[] {
  return tasteProfile(product, notes).traits;
}

/** Labels only, for saving with a scan. */
export function tasteTraitLabels(product: OffProduct): string[] {
  return tasteTraits(product).map((t) => t.label);
}

/** English words from the name that describe preparation/texture/flavor — used to build a fallback search. */
export function searchDescriptors(product: OffProduct): string[] {
  const traits = tasteTraits(product).filter((t) => t.sources.some((s) => s.startsWith('Product name')));
  const order: TraitId[] = ['roasted', 'baked', 'fried', 'crunchy', 'spicy', 'smoky', 'cheesy', 'garlic', 'ranch', 'chocolate', 'sweet', 'salty'];
  const word: Partial<Record<TraitId, string>> = {
    roasted: 'roasted', baked: 'baked', fried: 'fried', crunchy: 'crunchy', spicy: 'spicy', smoky: 'smoked',
    cheesy: 'cheese', garlic: 'garlic', ranch: 'ranch', chocolate: 'chocolate', sweet: 'sweet', salty: 'salted',
  };
  return order.filter((id) => traits.some((t) => t.id === id)).map((id) => word[id]!);
}

// ---------- Comparing two products ----------

export type Confidence = 'low' | 'medium' | 'high';
export type MatchLevel = 'close' | 'partial' | 'weak' | 'uncertain';

export type TasteMatch = {
  score: number; // 1–100
  confidence: Confidence;
  level: MatchLevel;
  /** True when the candidate isn't in the scanned product's own category (found by a broader search). */
  broader: boolean;
  /** Traits both products have, e.g. ['Salty', 'Roasted']. */
  shared: string[];
  /** e.g. 'similar saltiness (high)'. */
  sharedLevels: string[];
  /** Ways they clearly differ, e.g. 'roasted/snack vs canned'. */
  conflicts: string[];
  /** Flavor/seasoning/texture traits only the candidate has. */
  extra: string[];
  /** Kinds of trait the scanned product has but the candidate's data doesn't describe. */
  unknownDimensions: Dimension[];
};

/** Thresholds for the labels. Broader matches are capped below "close". */
export const CLOSE_MATCH_MIN_SCORE = 75;
export const PARTIAL_MATCH_MIN_SCORE = 45;
const BROADER_CAP = CLOSE_MATCH_MIN_SCORE - 1;

const DIMENSION_WEIGHT: Record<Dimension, number> = { flavor: 1, seasoning: 0.9, texture: 0.8, preparation: 0.6 };
const TASTE_DIMENSIONS: Dimension[] = ['flavor', 'seasoning'];
const DRY_PREP: TraitId[] = ['roasted', 'fried', 'baked', 'snack'];
const WET_PREP: TraitId[] = ['canned', 'frozen'];

function findConflicts(a: Set<TraitId>, b: Set<TraitId>): string[] {
  const conflicts: string[] = [];
  const has = (s: Set<TraitId>, ids: TraitId[]) => ids.some((id) => s.has(id));
  const label = (s: Set<TraitId>, ids: TraitId[]) =>
    ids
      .filter((id) => s.has(id))
      .map((id) => TRAIT_INFO[id].label.toLowerCase())
      .join('/');

  if (has(a, DRY_PREP) && has(b, WET_PREP) && !has(b, DRY_PREP))
    conflicts.push(`${label(a, DRY_PREP)} vs ${label(b, WET_PREP)}`);
  if (has(b, DRY_PREP) && has(a, WET_PREP) && !has(a, DRY_PREP))
    conflicts.push(`${label(a, WET_PREP)} vs ${label(b, DRY_PREP)}`);
  if (a.has('crunchy') && b.has('creamy') && !b.has('crunchy')) conflicts.push('crunchy vs creamy');
  if (a.has('creamy') && b.has('crunchy') && !b.has('creamy')) conflicts.push('creamy vs crunchy');
  if (a.has('salty') && !a.has('sweet') && b.has('sweet') && !b.has('salty')) conflicts.push('salty vs sweet');
  if (a.has('sweet') && !a.has('salty') && b.has('salty') && !b.has('sweet')) conflicts.push('sweet vs salty');
  return conflicts;
}

function levelGap(a?: IntensityLevel, b?: IntensityLevel): number | undefined {
  if (!a || !b) return undefined;
  const rank = { low: 0, medium: 1, high: 2 };
  return Math.abs(rank[a.level] - rank[b.level]);
}

/**
 * Taste match (estimate), 1–100.
 *
 * • Within each kind of trait (flavor, seasoning, texture, preparation) that
 *   BOTH products describe, we check how many of the scanned product's traits
 *   the candidate also has.
 * • Clear differences — roasted snack vs canned/frozen, crunchy vs creamy,
 *   salty vs sweet, or saltiness/sweetness two levels apart (low vs high) —
 *   pull the score down.
 * • The score is capped by the evidence: 1 shared trait → max 55; 2 → max 85;
 *   3+ → 100. A kind of trait the candidate doesn't describe → max 85.
 * • A product from outside the scanned product's own category ("broader
 *   match") is capped at 74, so it can never be labelled a close match.
 * • If either product's data doesn't describe its flavor or seasoning, the
 *   match is "uncertain" and scores at most 40 (a bit more for the same
 *   category, which is weak but real evidence).
 */
export function tasteMatch(
  scanned: OffProduct,
  candidate: OffProduct,
  input: { scannedNotes: readonly string[]; candidateNotes: readonly string[]; sameCategory: boolean }
): TasteMatch {
  const pa = tasteProfile(scanned, input.scannedNotes);
  const pb = tasteProfile(candidate, input.candidateNotes);
  const traitsA = pa.traits;
  const traitsB = pb.traits;
  const a = new Set(traitsA.map((t) => t.id));
  const b = new Set(traitsB.map((t) => t.id));
  const mapA = new Map(traitsA.map((t) => [t.id, t]));
  const mapB = new Map(traitsB.map((t) => [t.id, t]));
  const dimsA = new Set(traitsA.map((t) => t.dimension));
  const dimsB = new Set(traitsB.map((t) => t.dimension));
  const broader = !input.sameCategory;

  const sharedIds = [...a].filter((id) => b.has(id));
  const shared = sharedIds.map((id) => TRAIT_INFO[id].label);
  const conflicts = findConflicts(a, b);
  const nameA = productNameText(scanned);
  const nameB = productNameText(candidate);
  if (a.has('salty') && NOT_SALTY.test(nameB) && !NOT_SALTY.test(nameA)) conflicts.push('salted vs unsalted');
  if (a.has('sweet') && NOT_SWEET.test(nameB) && !NOT_SWEET.test(nameA)) conflicts.push('sweet vs unsweetened');

  const sharedLevels: string[] = [];
  const saltGap = levelGap(pa.saltiness, pb.saltiness);
  const sugarGap = levelGap(pa.sweetness, pb.sweetness);
  if (saltGap === 2) conflicts.push(`${pa.saltiness!.level} vs ${pb.saltiness!.level} saltiness`);
  else if (saltGap === 0 && pa.saltiness!.level !== 'low') sharedLevels.push(`similar saltiness (${pa.saltiness!.level})`);
  if (sugarGap === 2) conflicts.push(`${pa.sweetness!.level} vs ${pb.sweetness!.level} sweetness`);
  else if (sugarGap === 0 && pa.sweetness!.level !== 'low') sharedLevels.push(`similar sweetness (${pa.sweetness!.level})`);

  const extra = traitsB.filter((t) => !a.has(t.id) && t.dimension !== 'preparation').map((t) => t.label);
  const unknownDimensions = [...dimsA].filter((d) => !dimsB.has(d));
  const describesTaste = (dims: Set<Dimension>) => TASTE_DIMENSIONS.some((d) => dims.has(d));

  // Not enough taste data on one side: only a weak, clearly-labelled estimate.
  if (!describesTaste(dimsA) || !describesTaste(dimsB)) {
    let score = 5 + 8 * sharedIds.length + 5 * sharedLevels.length + (input.sameCategory ? 15 : 0);
    if (conflicts.length) score = Math.min(score, 15);
    score = Math.max(1, Math.min(40, score));
    return { score, confidence: 'low', level: 'uncertain', broader, shared, sharedLevels, conflicts, extra, unknownDimensions };
  }

  // Coverage of the scanned product's traits, in kinds both products describe.
  let covered = 0;
  let total = 0;
  for (const trait of traitsA) {
    if (!dimsB.has(trait.dimension)) continue;
    const w = DIMENSION_WEIGHT[trait.dimension];
    total += w;
    if (b.has(trait.id)) covered += w;
  }
  let similarity = total ? covered / total : 0;
  similarity += 0.05 * sharedLevels.length;
  similarity -= Math.min(0.36, 0.12 * extra.length);
  similarity -= 0.4 * conflicts.length;
  similarity = Math.max(0, Math.min(1, similarity));

  let score = 1 + Math.round(99 * similarity);
  const sharedTaste = sharedIds.some((id) => TASTE_DIMENSIONS.includes(TRAIT_INFO[id].dimension));
  if (sharedIds.length === 0) score = Math.min(score, 20);
  else if (sharedIds.length === 1 || !sharedTaste) score = Math.min(score, 55);
  else if (sharedIds.length === 2) score = Math.min(score, 85);
  if (unknownDimensions.length) score = Math.min(score, 85);
  if (conflicts.length) score = Math.min(score, 40);
  if (broader) score = Math.min(score, BROADER_CAP);

  // Confidence: how much stated (not inferred) evidence backs the shared traits.
  const statedBoth = sharedIds.filter((id) => mapA.get(id)!.stated && mapB.get(id)!.stated).length;
  let confidence: Confidence;
  if (traitsA.length < 2 || traitsB.length < 2 || statedBoth === 0) confidence = 'low';
  else if (sharedIds.length >= 3 && statedBoth >= 2 && unknownDimensions.length === 0 && !broader) confidence = 'high';
  else confidence = 'medium';

  const close =
    !broader &&
    score >= CLOSE_MATCH_MIN_SCORE &&
    sharedIds.length >= 2 &&
    sharedTaste &&
    conflicts.length === 0 &&
    confidence !== 'low';
  const level: MatchLevel = close ? 'close' : score >= PARTIAL_MATCH_MIN_SCORE ? 'partial' : 'weak';

  return { score, confidence, level, broader, shared, sharedLevels, conflicts, extra, unknownDimensions };
}

/** True when the scanned product has no flavor or seasoning trait in its data or the user's notes. */
export function lacksTasteInfo(product: OffProduct, notes: readonly string[]): boolean {
  return !tasteTraits(product, notes).some((t) => TASTE_DIMENSIONS.includes(t.dimension));
}

export function joinLabels(labels: string[]): string {
  const lower = labels.map((l) => l.toLowerCase());
  if (lower.length <= 1) return lower.join('');
  return `${lower.slice(0, -1).join(', ')} and ${lower[lower.length - 1]}`;
}
