import type { Diet } from '@/lib/app-prefs';
import type { OffProduct } from '@/lib/open-food-facts';

/**
 * Checks a product against the user's own dietary preferences, using only what
 * Open Food Facts lists (allergens, "may contain" traces, and its vegan /
 * vegetarian ingredient analysis). Missing data is reported as unknown, never
 * as safe. This is a reading aid, not medical or allergy advice.
 */

/** The 14 major allergens, as Open Food Facts tags them. */
export const ALLERGENS: { tag: string; label: string }[] = [
  { tag: 'en:gluten', label: 'Gluten' },
  { tag: 'en:milk', label: 'Milk' },
  { tag: 'en:eggs', label: 'Eggs' },
  { tag: 'en:peanuts', label: 'Peanuts' },
  { tag: 'en:nuts', label: 'Tree nuts' },
  { tag: 'en:soybeans', label: 'Soy' },
  { tag: 'en:sesame-seeds', label: 'Sesame' },
  { tag: 'en:fish', label: 'Fish' },
  { tag: 'en:crustaceans', label: 'Crustaceans' },
  { tag: 'en:molluscs', label: 'Molluscs' },
  { tag: 'en:celery', label: 'Celery' },
  { tag: 'en:mustard', label: 'Mustard' },
  { tag: 'en:lupin', label: 'Lupin' },
  { tag: 'en:sulphur-dioxide-and-sulphites', label: 'Sulphites' },
];

/**
 * Common foods to avoid beyond the major allergens. Matched against the listed
 * ingredients by whole words; `terms` adds obvious names for the same food.
 */
export const AVOID_FOODS: { label: string; terms: string[] }[] = [
  { label: 'Pork', terms: ['pork', 'ham', 'bacon', 'lard', 'pancetta', 'prosciutto'] },
  { label: 'Beef', terms: ['beef'] },
  { label: 'Chicken', terms: ['chicken'] },
  { label: 'Coconut', terms: ['coconut'] },
  { label: 'Corn', terms: ['corn', 'maize'] },
  { label: 'Garlic', terms: ['garlic'] },
  { label: 'Onion', terms: ['onion'] },
  { label: 'Palm oil', terms: ['palm oil', 'palm fat', 'palm kernel'] },
];

/** Nutrient goals; `key` is the Open Food Facts per-100 g field. */
export const GOALS: { id: string; label: string; key: string; better: 'lower' | 'higher'; unit: string }[] = [
  { id: 'sugars', label: 'Less sugar', key: 'sugars_100g', better: 'lower', unit: 'g' },
  { id: 'salt', label: 'Less salt', key: 'salt_100g', better: 'lower', unit: 'g' },
  { id: 'saturated-fat', label: 'Less saturated fat', key: 'saturated-fat_100g', better: 'lower', unit: 'g' },
  { id: 'energy', label: 'Fewer calories', key: 'energy-kcal_100g', better: 'lower', unit: 'kcal' },
  { id: 'proteins', label: 'More protein', key: 'proteins_100g', better: 'higher', unit: 'g' },
  { id: 'fiber', label: 'More fiber', key: 'fiber_100g', better: 'higher', unit: 'g' },
];

export type DietFlag = {
  /** conflict: the data says it doesn't fit; caution: "may contain"/"maybe"; unknown: not listed; ok: fits as listed. */
  level: 'conflict' | 'caution' | 'unknown' | 'ok';
  text: string;
};

export function hasDiet(diet: Diet): boolean {
  return diet.vegan || diet.vegetarian || hasAvoidList(diet) || diet.goals.length > 0;
}

export function hasAvoidList(diet: Diet): boolean {
  return diet.allergens.length > 0 || diet.customAvoid.length > 0;
}

/** Words of a tag or name, lower-case and accent-free, e.g. "en:palm-oil" → ["palm", "oil"]. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[a-z]{2}:/, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** "tomatoes" → "tomato", "berries" → "berry", "peanuts" → "peanut". */
function singular(w: string): string {
  return w.replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/([^s])s$/, '$1');
}

/** True when `term`'s words appear together in `tag` (as whole words, singular or plural). */
export function mentions(tag: string, term: string): boolean {
  const t = words(tag).map(singular);
  const q = words(term).map(singular);
  if (q.length === 0) return false;
  return t.some((_, i) => q.every((w, j) => t[i + j] === w));
}

function termsFor(item: string): string[] {
  return AVOID_FOODS.find((f) => f.label.toLowerCase() === item.trim().toLowerCase())?.terms ?? [item];
}

export function dietFlags(product: OffProduct, diet: Diet): DietFlag[] {
  const flags: DietFlag[] = [];
  const analysis = product.ingredients_analysis_tags ?? [];

  const style = diet.vegan ? 'vegan' : diet.vegetarian ? 'vegetarian' : undefined;
  if (style) {
    const Name = style === 'vegan' ? 'Vegan' : 'Vegetarian';
    if (analysis.includes(`en:non-${style}`)) flags.push({ level: 'conflict', text: `Not ${style}, based on its ingredients` });
    else if (analysis.includes(`en:maybe-${style}`)) flags.push({ level: 'caution', text: `Maybe ${style}: some ingredients could be animal-derived` });
    else if (analysis.includes(`en:${style}`)) flags.push({ level: 'ok', text: `${Name}, based on its listed ingredients` });
    else flags.push({ level: 'unknown', text: `${Name} status unknown: ingredients not analysed` });
  }

  if (diet.allergens.length > 0) {
    const contains = product.allergens_tags ?? [];
    const traces = product.traces_tags ?? [];
    const ingredientsListed = (product.ingredients_tags ?? []).length > 0;
    const clear: string[] = [];
    for (const { tag, label } of ALLERGENS.filter((a) => diet.allergens.includes(a.tag))) {
      if (contains.includes(tag)) flags.push({ level: 'conflict', text: `Contains ${label.toLowerCase()} (listed allergen)` });
      else if (traces.includes(tag)) flags.push({ level: 'caution', text: `Check ingredients: may contain ${label.toLowerCase()}` });
      else clear.push(label.toLowerCase());
    }
    if (clear.length > 0) {
      flags.push(
        ingredientsListed || contains.length > 0
          ? { level: 'ok', text: `No ${clear.join(', ')} listed — still check the package` }
          : { level: 'unknown', text: `Check ingredients: allergens aren’t listed, so ${clear.join(', ')} can’t be checked` }
      );
    }
  }

  if (diet.customAvoid.length > 0) {
    const ingredients = product.ingredients_tags ?? [];
    const listedTags = [...ingredients, ...(product.allergens_tags ?? [])];
    const traces = product.traces_tags ?? [];
    const clear: string[] = [];
    for (const item of diet.customAvoid) {
      const terms = termsFor(item);
      const found = (tags: string[]) => tags.some((tag) => terms.some((term) => mentions(tag, term)));
      if (found(listedTags)) flags.push({ level: 'conflict', text: `Contains ${item.toLowerCase()} (listed ingredient)` });
      else if (found(traces)) flags.push({ level: 'caution', text: `Check ingredients: may contain ${item.toLowerCase()}` });
      else clear.push(item.toLowerCase());
    }
    if (clear.length > 0) {
      flags.push(
        ingredients.length > 0
          ? { level: 'ok', text: `No ${clear.join(', ')} found in the listed ingredients — still check the package` }
          : { level: 'unknown', text: `Check ingredients: ingredients aren’t listed, so ${clear.join(', ')} can’t be checked` }
      );
    }
  }
  return flags;
}

/** Data is missing or says "may contain": never present the product as a confirmed fit. */
export function needsIngredientCheck(product: OffProduct, diet: Diet): boolean {
  return dietFlags(product, diet).some((f) => f.level === 'caution' || f.level === 'unknown');
}

/** True when the listed data clearly conflicts with the user's choices (used to hide alternatives). */
export function conflictsWithDiet(product: OffProduct, diet: Diet): boolean {
  return dietFlags(product, diet).some((f) => f.level === 'conflict');
}
