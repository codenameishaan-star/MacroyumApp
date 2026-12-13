import { genericFromProducts, type GenericValues, type MacroyumScore } from '@/lib/macroyum-score';
import {
  categoryPageUrl,
  LookupError,
  searchByCategory,
  searchByText,
  type OffProduct,
} from '@/lib/open-food-facts';
import { humanizeTag, searchDescriptors, tasteTraits } from '@/lib/taste-match';

/**
 * Finding taste alternatives in Open Food Facts (taste first; health is a
 * separate measure).
 *
 * Up to three searches per scan, in this order, stopping early once there are
 * enough close taste matches:
 *   1. Same category — the scanned product's most specific English category.
 *   2. Name search (fallback) — Open Food Facts' text search for taste words
 *      plus the kind of food, e.g. "roasted edamame".
 *   3. Broader category — a taste-based category such as "Salty snacks" or
 *      "Sweet spreads" (or the category OFF itself uses for comparisons).
 *
 * Every candidate is a real Open Food Facts product. A candidate that isn't in
 * the scanned product's own category is a "broader match" and its taste score
 * is capped (see taste-match.ts). If nothing is found, the UI shows a clearly
 * labelled suggestion (a real category page / web search) instead.
 */

export const MAX_ALTERNATIVES = 3;
/** Products gathered before taste ranking. */
const CANDIDATE_POOL = 60;

export type SearchKind = 'category' | 'text' | 'broader';

export type Candidate = {
  product: OffProduct;
  /** In the scanned product's own (most specific) category. */
  sameCategory: boolean;
  foundBy: SearchKind;
};

export type SearchStep = { kind: SearchKind; label: string; ok: boolean; found: number };

/** Shown when no product can be suggested: real places to look, not products. */
export type Suggestion = {
  categoryLabel?: string;
  categoryUrl?: string;
  searchQuery?: string;
};

export type AlternativesResult = {
  candidates: Candidate[];
  steps: SearchStep[];
  checked: number;
  /** The scanned product's own category, if it has one. */
  categoryLabel?: string;
  suggestion: Suggestion;
  /** Typical values for that category, to fill in missing nutrition values (labelled as estimates). */
  generic?: GenericValues;
};

// Category tags too general to describe "the kind of food".
const GENERIC_CATEGORIES = new Set([
  'en:snacks',
  'en:salty-snacks',
  'en:sweet-snacks',
  'en:appetizers',
  'en:foods',
  'en:plant-based-foods',
  'en:plant-based-foods-and-beverages',
  'en:beverages',
  'en:groceries',
  'en:meals',
]);

function englishCategories(product: OffProduct): string[] {
  // The hierarchy runs from broad to specific.
  return (product.categories_hierarchy ?? product.categories_tags ?? []).filter((t) => /^en:[a-z0-9-]+$/.test(t));
}

function mostSpecificCategory(product: OffProduct): string | undefined {
  const cats = englishCategories(product);
  return cats[cats.length - 1];
}

/** "edamame", "hazelnut spreads"… — the kind of food, for a text search. */
function foodNoun(product: OffProduct): string | undefined {
  const specific = [...englishCategories(product)].reverse().find((c) => !GENERIC_CATEGORIES.has(c));
  if (specific) return humanizeTag(specific).toLowerCase();
  const name = (product.product_name ?? product.product_name_en ?? '').toLowerCase();
  const words = name.match(/[a-z]{3,}/g) ?? [];
  return words.slice(0, 3).join(' ') || undefined;
}

export function fallbackQuery(product: OffProduct): string | undefined {
  const noun = foodNoun(product);
  if (!noun) return undefined;
  const descriptor = searchDescriptors(product).find((d) => !noun.includes(d));
  return descriptor ? `${descriptor} ${noun}` : noun;
}

/** A taste-based broader category, e.g. salty crunchy snack → Salty snacks. */
function broaderCategory(product: OffProduct, specific?: string): string | undefined {
  const ids = new Set(tasteTraits(product).map((t) => t.id));
  let tag: string | undefined;
  if (ids.has('salty') && (ids.has('snack') || ids.has('crunchy') || ids.has('roasted'))) tag = 'en:salty-snacks';
  else if (ids.has('sweet') && ids.has('creamy')) tag = 'en:sweet-spreads';
  else if (ids.has('sweet') && (ids.has('snack') || ids.has('crunchy'))) tag = 'en:sweet-snacks';
  else if (ids.has('chocolate')) tag = 'en:chocolates';
  else {
    const cats = englishCategories(product);
    tag = product.compared_to_category ?? cats[cats.length - 2];
  }
  return tag && tag !== specific && /^[a-z]{2}:[a-z0-9-]+$/.test(tag) ? tag : undefined;
}

/** Used to skip regional variants of the scanned product and repeated listings of one product. */
function nameKey(product: OffProduct): string {
  return (product.product_name ?? product.product_name_en ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * @param enough Called after each search; return true to skip the remaining
 *   searches (the UI counts close taste matches, which depend on the user's notes).
 */
export async function findAlternatives(
  product: OffProduct,
  enough: (candidates: Candidate[]) => boolean,
  signal?: AbortSignal
): Promise<AlternativesResult> {
  const specific = mostSpecificCategory(product);
  const query = fallbackQuery(product);
  const broader = broaderCategory(product, specific);

  const plan: { kind: SearchKind; label: string; run: () => Promise<OffProduct[]> }[] = [];
  if (specific) plan.push({ kind: 'category', label: humanizeTag(specific), run: () => searchByCategory(specific, signal) });
  if (query) plan.push({ kind: 'text', label: `“${query}”`, run: () => searchByText(query, signal) });
  if (broader) plan.push({ kind: 'broader', label: humanizeTag(broader), run: () => searchByCategory(broader, signal) });

  const suggestion: Suggestion = {
    categoryLabel: specific ? humanizeTag(specific) : broader ? humanizeTag(broader) : undefined,
    categoryUrl: specific ? categoryPageUrl(specific) : broader ? categoryPageUrl(broader) : undefined,
    searchQuery: query,
  };

  const seenCodes = new Set<string>([product.code ?? '']);
  const seenNames = new Set<string>([nameKey(product)]);
  const candidates: Candidate[] = [];
  const steps: SearchStep[] = [];
  let checked = 0;
  let firstError: unknown;
  let generic: GenericValues | undefined;

  for (const step of plan) {
    if (candidates.length > 0 && (enough(candidates) || candidates.length >= CANDIDATE_POOL)) break;
    let results: OffProduct[];
    try {
      results = await step.run();
    } catch (error) {
      if (signal?.aborted) throw error;
      firstError ??= error;
      steps.push({ kind: step.kind, label: step.label, ok: false, found: 0 });
      // Rate limit: later searches would fail too; keep what we have.
      if (error instanceof LookupError && error.kind === 'rate_limited') break;
      continue;
    }
    // Only a specific category is a reasonable "generic food" match (not e.g. "Snacks").
    if (step.kind === 'category' && specific && !GENERIC_CATEGORIES.has(specific)) {
      generic = genericFromProducts(humanizeTag(specific), results.filter((r) => r.code !== product.code));
    }
    let found = 0;
    for (const candidate of results) {
      checked++;
      const code = candidate.code ?? '';
      const name = (candidate.product_name ?? candidate.product_name_en ?? '').trim();
      if (!code || !name || seenCodes.has(code) || seenNames.has(nameKey(candidate))) continue;
      seenCodes.add(code);
      seenNames.add(nameKey(candidate));
      const sameCategory = !!specific && (candidate.categories_tags ?? []).includes(specific);
      candidates.push({ product: candidate, sameCategory, foundBy: step.kind });
      found++;
    }
    steps.push({ kind: step.kind, label: step.label, ok: true, found });
  }

  // Every search failed: report the error so the user can try again.
  if (candidates.length === 0 && steps.length > 0 && steps.every((s) => !s.ok) && firstError) throw firstError;

  if (generic && product.code) typicalValues.set(product.code, generic);
  return { candidates, steps, checked, categoryLabel: specific ? humanizeTag(specific) : undefined, suggestion, generic };
}

// Typical category values found while loading a product's alternatives, so a search card can score with
// the same inputs as that product's details screen. shortcut: session memory only, grows by one small entry per product opened.
const typicalValues = new Map<string, GenericValues>();

export function typicalValuesFor(code: string): GenericValues | undefined {
  return typicalValues.get(code);
}

// ---------- Health, as a separate measure ----------

export type HealthComparison =
  | { kind: 'healthier' | 'same' | 'not_healthier'; own: number; alt: number }
  | { kind: 'unknown'; reason: string };

/**
 * Compares Macroyum Nutrition Scores of the same food type. Says "healthier" or
 * "not healthier" only when the score ranges don't overlap, so incomplete data
 * can never make a product look better than the evidence supports.
 */
export function compareHealth(own: MacroyumScore, other: MacroyumScore): HealthComparison {
  if (other.productType !== own.productType) return { kind: 'unknown', reason: 'they’re different types of food, scored under different rules' };
  if (own.typeSource === 'assumed' || other.typeSource === 'assumed') return { kind: 'unknown', reason: 'the type of food isn’t known for both' };
  if (other.min > own.max) return { kind: 'healthier', own: own.score, alt: other.score };
  if (other.max < own.min) return { kind: 'not_healthier', own: own.score, alt: other.score };
  if (own.min === own.max && other.min === other.max) return { kind: 'same', own: own.score, alt: other.score };
  return { kind: 'unknown', reason: 'nutrition data is too incomplete to tell — their score ranges overlap' };
}
