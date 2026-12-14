import type { OffProduct } from '@/lib/open-food-facts';
import { humanizeTag } from '@/lib/taste-match';

/**
 * A small snapshot of a product's listed data, saved with each scan, so a later scan of the same barcode can show
 * what changed in Open Food Facts (a recipe change, or someone correcting the data).
 */
export type ProductFacts = { per100: Record<string, number>; ingredients: string[]; modified?: number };

// Same nutrients and units as the nutrition table (open-food-facts NUTRITION_FACTS, without kJ).
const NUTRIENTS: { key: string; label: string; unit: string }[] = [
  { key: 'energy-kcal', label: 'Energy', unit: 'kcal' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'saturated-fat', label: 'Saturated fat', unit: 'g' },
  { key: 'carbohydrates', label: 'Carbohydrates', unit: 'g' },
  { key: 'sugars', label: 'Sugars', unit: 'g' },
  { key: 'fiber', label: 'Fiber', unit: 'g' },
  { key: 'proteins', label: 'Protein', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];
const MAX_INGREDIENTS = 40;

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

export function factsOf(product: OffProduct): ProductFacts {
  const per100: Record<string, number> = {};
  for (const { key } of NUTRIENTS) {
    const v = num(product.nutriments?.[`${key}_100g`]);
    if (v !== undefined) per100[key] = v;
  }
  const ingredients = (product.ingredients_tags ?? []).filter((t) => typeof t === 'string').slice(0, MAX_INGREDIENTS);
  const modified = num(product.last_modified_t);
  return { per100, ingredients, ...(modified !== undefined ? { modified } : {}) };
}

export type FactChange = { text: string };

/**
 * What differs between an earlier snapshot and now. A nutrient counts as changed only when it moved by at least
 * 0.2 g (2 kcal for energy) and at least 3%, so rounding differences don't show. A value that appeared or
 * disappeared is reported as such. Ingredients compare only when both snapshots list some.
 */
export function factChanges(before: unknown, now: ProductFacts): FactChange[] {
  const prev = before as Partial<ProductFacts> | undefined;
  if (!prev || typeof prev !== 'object' || typeof prev.per100 !== 'object' || prev.per100 === null) return [];
  const changes: FactChange[] = [];
  const fmt = (n: number) => String(Number(n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)));
  for (const { key, label, unit } of NUTRIENTS) {
    const a = num((prev.per100 as Record<string, unknown>)[key]);
    const b = now.per100[key];
    if (a === undefined && b === undefined) continue;
    if (a === undefined) changes.push({ text: `${label} now listed: ${fmt(b!)} ${unit} per 100 g/ml` });
    else if (b === undefined) changes.push({ text: `${label} no longer listed (was ${fmt(a)} ${unit})` });
    else {
      const diff = Math.abs(a - b);
      if (diff >= (unit === 'kcal' ? 2 : 0.2) && diff >= 0.03 * Math.max(a, b)) changes.push({ text: `${label} ${fmt(a)} → ${fmt(b)} ${unit} per 100 g/ml` });
    }
  }
  const was = Array.isArray(prev.ingredients) ? prev.ingredients.filter((t): t is string => typeof t === 'string') : [];
  if (was.length && now.ingredients.length) {
    const added = now.ingredients.filter((t) => !was.includes(t));
    const removed = was.filter((t) => !now.ingredients.includes(t));
    const list = (tags: string[]) => tags.slice(0, 6).map(humanizeTag).join(', ') + (tags.length > 6 ? ` and ${tags.length - 6} more` : '');
    if (added.length) changes.push({ text: `Ingredients added: ${list(added)}` });
    if (removed.length) changes.push({ text: `Ingredients removed: ${list(removed)}` });
  }
  return changes;
}
