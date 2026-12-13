import type { Portion, PortionUnit } from '@/lib/food-log';
import type { OffProduct } from '@/lib/open-food-facts';

/**
 * Which amount units a product supports, and the energy for an amount — only from values
 * the product data lists. Nothing is assumed: no default serving, no density guess
 * between grams and millilitres.
 */

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** True when the product's values are per 100 ml (drinks), false per 100 g, undefined if unknown. */
export function isLiquid(product: OffProduct): boolean | undefined {
  const per = (product.nutrition_data_per ?? '').toLowerCase();
  if (per.includes('ml')) return true;
  const unit = (product.product_quantity_unit ?? '').toLowerCase();
  if (unit === 'ml' || unit === 'l' || unit === 'cl') return true;
  if (unit === 'g' || unit === 'kg') return false;
  const q = (product.quantity ?? '').toLowerCase();
  if (/\d\s*(ml|cl|l)\b/.test(q)) return true;
  if (/\d\s*(g|kg)\b/.test(q)) return false;
  if (per.includes('100g')) return false;
  return undefined;
}

/** Servings always (the package's serving size, or the user's usual portion); grams or millilitres when the data says which. */
export function portionUnits(product: OffProduct | undefined): PortionUnit[] {
  if (!product) return ['serving', 'g', 'ml'];
  const liquid = isLiquid(product);
  if (liquid === true) return ['serving', 'ml'];
  if (liquid === false) return ['serving', 'g'];
  return ['serving'];
}

/**
 * Energy in kcal for a portion, or undefined when the data can't say:
 * per 100 g/ml values for grams/millilitres, per-serving values for servings.
 */
export function energyFor(product: OffProduct | undefined, portion: Portion | undefined): number | undefined {
  if (!product || !portion) return undefined;
  const n = product.nutriments ?? {};
  if (portion.unit === 'serving') {
    const perServing = num(n['energy-kcal_serving']);
    return perServing === undefined ? undefined : Math.round(perServing * portion.amount);
  }
  const liquid = isLiquid(product);
  if ((portion.unit === 'ml') !== (liquid === true) || liquid === undefined) return undefined;
  const per100 = num(n['energy-kcal_100g']);
  return per100 === undefined ? undefined : Math.round((per100 * portion.amount) / 100);
}

/** The listed serving size in grams/ml, e.g. "30 g" → 30, only when its unit matches the product's. */
export function servingQuantity(product: OffProduct | undefined): { amount: number; unit: 'g' | 'ml' } | undefined {
  const m = (product?.serving_size ?? '').toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(g|ml)\b/);
  if (!m) return undefined;
  const amount = Number(m[1].replace(',', '.'));
  return amount > 0 ? { amount, unit: m[2] as 'g' | 'ml' } : undefined;
}
