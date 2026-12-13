import type { Diet } from '@/lib/app-prefs';
import { compareHealth, type HealthComparison } from '@/lib/alternatives';
import { conflictsWithDiet, hasAvoidList, needsIngredientCheck } from '@/lib/diet';
import { foodKey, type FoodLog } from '@/lib/food-log';
import { getMacroyumScore, type MacroyumScore } from '@/lib/macroyum-score';
import { lookupProduct, searchByCategory, type OffProduct } from '@/lib/open-food-facts';
import { humanizeTag, TRAIT_LABELS, tasteTraits, type TraitId } from '@/lib/taste-match';

/**
 * A modest taste profile from logged foods, and suggestions ranked by taste fit.
 *
 * Only flavor traits the product data states (name, category, ingredients) count;
 * foods without them are counted as "no flavor info", never guessed. A trait is
 * called a likely favorite only after enough evidence (see the constants below).
 * Taste fit and the nutrition score are kept separate.
 */

/** Foods with flavor info needed before the app says anything about preferences. */
export const MIN_FOODS_WITH_FLAVOR_INFO = 5;
/** A trait counts as a likely favorite when it's in at least this many logged foods… */
const MIN_TRAIT_COUNT = 3;
/** …and in at least this share of the logged foods that have flavor info. */
const MIN_TRAIT_SHARE = 0.3;

export type TraitStat = { id: TraitId; label: string; count: number; share: number; hidden: boolean };
export type FrequentFood = { barcode: string; name: string; brand?: string; imageUrl?: string; foodKind: string; category?: string; count: number;
  /** The newest log of this food, for "Log again". */
  lastId: string;
  source: FoodLog['source'];
};

export type HabitSummary = {
  total: number;
  last7Days: number;
  withFlavorInfo: number;
  frequent: FrequentFood[];
  /** Different foods logged most recently, newest first, for "Log again". */
  recent: FrequentFood[];
  /** Every trait seen, most common first. */
  traits: TraitStat[];
  /** Likely favorites (enough evidence, not hidden by the user). Empty until there's enough data. */
  liked: TraitStat[];
  enoughData: boolean;
  /** Logs grouped by local calendar day, newest first. */
  days: { key: string; date: Date; logs: FoodLog[] }[];
};

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function summarize(logs: readonly FoodLog[], hiddenTraits: readonly string[], now = new Date()): HabitSummary {
  const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const counts = new Map<TraitId, number>();
  const foods = new Map<string, FrequentFood>();
  const days = new Map<string, { key: string; date: Date; logs: FoodLog[] }>();
  let withFlavorInfo = 0;
  let last7Days = 0;

  for (const log of logs) {
    const at = new Date(log.eatenAt);
    if (at.getTime() >= weekAgo && at.getTime() <= now.getTime()) last7Days++;
    if (log.traits.length > 0) withFlavorInfo++;
    for (const t of new Set(log.traits)) counts.set(t, (counts.get(t) ?? 0) + 1);
    const food = foods.get(foodKey(log)) ?? { barcode: log.barcode, name: log.name, brand: log.brand, imageUrl: log.imageUrl, foodKind: log.foodKind, category: log.category, count: 0, lastId: log.id, source: log.source };
    food.count++;
    foods.set(foodKey(log), food);
    const key = dayKey(at);
    const day = days.get(key) ?? { key, date: new Date(at.getFullYear(), at.getMonth(), at.getDate()), logs: [] };
    day.logs.push(log);
    days.set(key, day);
  }

  const traits: TraitStat[] = [...counts]
    .filter(([id]) => id in TRAIT_LABELS)
    .map(([id, count]) => ({ id, label: TRAIT_LABELS[id], count, share: withFlavorInfo ? count / withFlavorInfo : 0, hidden: hiddenTraits.includes(id) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const enoughData = withFlavorInfo >= MIN_FOODS_WITH_FLAVOR_INFO;

  return {
    total: logs.length,
    last7Days,
    withFlavorInfo,
    // Logs come newest first, so a Map keeps foods in the order they were last eaten.
    recent: [...foods.values()].slice(0, 6),
    frequent: [...foods.values()].filter((f) => f.count >= 2).sort((a, b) => b.count - a.count).slice(0, 5),
    traits,
    liked: enoughData ? traits.filter((t) => !t.hidden && t.count >= MIN_TRAIT_COUNT && t.share >= MIN_TRAIT_SHARE) : [],
    enoughData,
    days: [...days.values()].sort((a, b) => b.date.getTime() - a.date.getTime()),
  };
}

// ---------- Suggestions ----------

export type Recommendation = {
  product: OffProduct;
  /** 0–100: how much of the user's likely-favorite flavors this product's data states. */
  tasteFit: number;
  sharedTraits: string[];
  basedOn: FrequentFood;
  score: MacroyumScore;
  /** Compared with the logged food it was found from; 'unknown' unless the data supports a comparison. */
  health: HealthComparison;
  /** Ingredient/allergen data is missing or says "may contain" something the user avoids. */
  checkIngredients: boolean;
};

/** Taste fit of a product against liked traits, or null when its data states no flavors (can't judge). */
export function tasteFit(product: OffProduct, liked: readonly TraitStat[]): { fit: number; shared: TraitStat[] } | null {
  const own = new Set(tasteTraits(product).filter((t) => t.stated).map((t) => t.id));
  if (own.size === 0 || liked.length === 0) return null;
  const shared = liked.filter((t) => own.has(t.id));
  const total = liked.reduce((s, t) => s + t.share, 0);
  return { fit: Math.round((100 * shared.reduce((s, t) => s + t.share, 0)) / total), shared };
}

const MAX_SEED_CATEGORIES = 2;
const MAX_RECOMMENDATIONS = 5;

/**
 * Looks for foods in the same categories as the user's most-logged foods
 * (at most 2 cached category searches), ranks them by taste fit, and drops
 * anything the user's avoid list rules out.
 */
export async function findRecommendations(
  logs: readonly FoodLog[],
  summary: HabitSummary,
  diet: Diet,
  signal?: AbortSignal
): Promise<Recommendation[]> {
  if (summary.liked.length === 0) return [];
  const logged = new Set(logs.map((l) => l.barcode));
  const seeds: FrequentFood[] = [];
  for (const f of summary.frequent) {
    if (f.barcode && f.category && !seeds.some((s) => s.category === f.category)) seeds.push(f);
    if (seeds.length >= MAX_SEED_CATEGORIES) break;
  }

  const seen = new Set<string>();
  const out: Recommendation[] = [];
  for (const seed of seeds) {
    const [results, seedLookup] = await Promise.all([
      searchByCategory(seed.category!, signal),
      lookupProduct(seed.barcode, signal).catch(() => undefined),
    ]);
    const seedScore = seedLookup?.kind === 'found' ? getMacroyumScore(seedLookup.product) : undefined;
    for (const product of results) {
      const code = product.code ?? '';
      if (!code || logged.has(code) || seen.has(code)) continue;
      seen.add(code);
      if (conflictsWithDiet(product, diet)) continue;
      const fit = tasteFit(product, summary.liked);
      if (!fit || fit.fit === 0) continue;
      const score = getMacroyumScore(product);
      out.push({
        product,
        tasteFit: fit.fit,
        sharedTraits: fit.shared.map((t) => t.label),
        basedOn: seed,
        score,
        health: seedScore ? compareHealth(seedScore, score) : { kind: 'unknown', reason: 'the logged food’s nutrition data couldn’t be loaded' },
        checkIngredients: hasAvoidList(diet) && needsIngredientCheck(product, diet),
      });
    }
  }
  return out.sort((a, b) => b.tasteFit - a.tasteFit || b.score.score - a.score.score).slice(0, MAX_RECOMMENDATIONS);
}

export function categoryLabel(tag: string | undefined) {
  return tag ? humanizeTag(tag) : undefined;
}
