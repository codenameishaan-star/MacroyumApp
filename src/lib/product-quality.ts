import type { OffProduct } from '@/lib/open-food-facts';

/**
 * Checks on product data as Open Food Facts returns it: is it the product that was asked for,
 * where each part comes from, what is missing, and values that can't all be right.
 * Nothing here changes the data — it only describes it.
 */

/** Same barcode, allowing for leading zeros (a 12-digit UPC is the 13-digit EAN with a 0 in front). */
export function sameBarcode(a: string | undefined, b: string | undefined): boolean {
  const norm = (s: string | undefined) => (s ?? '').replace(/\D/g, '').replace(/^0+/, '');
  return !!norm(a) && norm(a) === norm(b);
}

export type FieldStatus = 'checked' | 'contributed' | 'missing';
export type FieldInfo = { label: string; status: FieldStatus; detail?: string };

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Where each part of the product information comes from, or that it's missing. */
export function fieldSources(product: OffProduct): { checked: boolean; fields: FieldInfo[]; lastUpdated?: Date } {
  const states = new Set(product.states_tags ?? []);
  // en:checked: an Open Food Facts moderator compared the data with the package photos.
  const checked = states.has('en:checked');
  const status = (present: boolean): FieldStatus => (!present ? 'missing' : checked ? 'checked' : 'contributed');
  const n = product.nutriments ?? {};
  const hasNutrition = Object.keys(n).some((k) => /_(100g|serving)$/.test(k) && num(n[k]) !== undefined);
  const labelPhoto = states.has('en:nutrition-photo-selected');
  const fields: FieldInfo[] = [
    { label: 'Name', status: status(!!(text(product.product_name) ?? text(product.product_name_en))) },
    { label: 'Brand', status: status(!!text(product.brands)) },
    { label: 'Package size', status: status(!!text(product.quantity)) },
    { label: 'Serving size', status: status(!!text(product.serving_size)) },
    {
      label: 'Nutrition facts',
      status: status(hasNutrition),
      detail: hasNutrition ? (labelPhoto ? 'A photo of the nutrition label is on file' : 'No nutrition label photo on file') : undefined,
    },
    { label: 'Ingredients', status: status((product.ingredients_tags ?? []).length > 0) },
    { label: 'Photo', status: status(!!(product.image_front_url ?? product.image_front_small_url)) },
  ];
  const t = num(product.last_modified_t);
  return { checked, fields, lastUpdated: t ? new Date(t * 1000) : undefined };
}

/** Problems Open Food Facts itself flags, in plain words (unknown ones are counted, not shown raw). */
const SOURCE_ERRORS: Record<string, string> = {
  'en:nutrition-data-per-serving-missing-serving-size': 'Values are listed per serving, but the serving size isn’t.',
  'en:energy-value-in-kcal-does-not-match-value-in-kj': 'Energy in kcal and kJ don’t agree.',
  'en:nutrition-value-over-105-sugars': 'Sugars over 105 g per 100 g.',
  'en:nutrition-value-over-105-fat': 'Fat over 105 g per 100 g.',
  'en:nutrition-value-over-105-carbohydrates': 'Carbohydrates over 105 g per 100 g.',
  'en:nutrition-value-over-105-proteins': 'Protein over 105 g per 100 g.',
  'en:nutrition-saturated-fat-greater-than-fat': 'Saturated fat is higher than total fat.',
  'en:nutrition-sugars-plus-starch-greater-than-carbohydrates': 'Sugars and starch add up to more than the carbohydrates.',
};

/**
 * Values that can't all be right, from Open Food Facts' own quality flags and simple checks:
 * parts larger than their total, more than 100 g in 100 g, impossible energy.
 */
export function dataIssues(product: OffProduct, requestedBarcode?: string): string[] {
  const issues: string[] = [];
  if (requestedBarcode && product.code && !sameBarcode(product.code, requestedBarcode)) {
    issues.push(`Open Food Facts returned barcode ${product.code} for ${requestedBarcode}. Check it matches your package.`);
  }
  const n = product.nutriments ?? {};
  const g = (k: string) => num(n[`${k}_100g`]);
  const fat = g('fat');
  const sat = g('saturated-fat');
  const carbs = g('carbohydrates');
  const sugars = g('sugars');
  const kcal = g('energy-kcal');
  const kj = g('energy-kj');
  if (Object.keys(n).some((k) => k.endsWith('_100g') && (num(n[k]) ?? 0) < 0)) issues.push('Some values are below zero.');
  if (fat !== undefined && sat !== undefined && sat > fat + 0.1) issues.push('Saturated fat is higher than total fat.');
  if (carbs !== undefined && sugars !== undefined && sugars > carbs + 0.1) issues.push('Sugars are higher than total carbohydrates.');
  const parts = [fat, carbs, g('proteins'), g('fiber'), g('salt')].filter((v): v is number => v !== undefined);
  if (parts.length >= 3 && parts.reduce((a, b) => a + b, 0) > 105) issues.push('Fat, carbohydrates, protein, fibre and salt add up to more than 100 g per 100 g.');
  if (kcal !== undefined && kcal > 900) issues.push('Energy is above 900 kcal per 100 g, more than pure fat.');
  if (kcal && kj && (kj / kcal < 3.8 || kj / kcal > 4.5)) issues.push('Energy in kcal and kJ don’t agree.');
  for (const tag of product.data_quality_errors_tags ?? []) {
    const msg = SOURCE_ERRORS[tag];
    if (msg && !issues.includes(msg)) issues.push(msg);
  }
  const unknown = (product.data_quality_errors_tags ?? []).filter((t) => !SOURCE_ERRORS[t]).length;
  if (unknown > 0) issues.push(`Open Food Facts flags ${unknown} other possible ${unknown === 1 ? 'error' : 'errors'} in this product’s data.`);
  return issues;
}

// ---------- Duplicates in search results ----------

function normalize(s: string | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** "500 g", "500g", "0.5 kg" → "500g"; "1 L", "100 cl", "1000 ml" → "1000ml". Other text is normalised as is. */
export function normalizeQuantity(q: string | undefined): string {
  const m = (q ?? '').toLowerCase().replace(',', '.').match(/^\s*(\d+(?:\.\d+)?)\s*(kg|g|mg|l|cl|dl|ml)\b/);
  if (!m) return normalize(q);
  const factor: Record<string, [number, string]> = { kg: [1000, 'g'], g: [1, 'g'], mg: [0.001, 'g'], l: [1000, 'ml'], dl: [100, 'ml'], cl: [10, 'ml'], ml: [1, 'ml'] };
  const [f, unit] = factor[m[2]];
  return `${Math.round(Number(m[1]) * f * 100) / 100}${unit}`;
}

/** Same product listed more than once: same name, brand and package size once spelling, accents and units are normalised. */
export function duplicateKey(p: OffProduct): string | undefined {
  const name = normalize(p.product_name ?? p.product_name_en);
  if (!name) return undefined;
  return `${name}|${normalize(p.brands?.split(',')[0])}|${normalizeQuantity(p.quantity)}`;
}

/**
 * Drops repeated listings, keeping the first (best match). Products without a name are kept as they are.
 * shortcut: different barcodes with identical name/brand/size are treated as one; regional variants can differ in recipe, which is why "Show all listings" exists.
 */
export function dedupeProducts(products: OffProduct[]): { products: OffProduct[]; hidden: number } {
  const seenCodes = new Set<string>();
  const seenKeys = new Set<string>();
  const out: OffProduct[] = [];
  for (const p of products) {
    const code = (p.code ?? '').replace(/^0+/, '');
    if (code && seenCodes.has(code)) continue;
    const key = duplicateKey(p);
    if (key && seenKeys.has(key)) continue;
    if (code) seenCodes.add(code);
    if (key) seenKeys.add(key);
    out.push(p);
  }
  return { products: out, hidden: products.length - out.length };
}

/** Open Food Facts pages where anyone can correct or report a product (edits are reviewed and kept in its history). */
export function correctionLinks(code: string) {
  const c = encodeURIComponent(code);
  return {
    edit: `https://world.openfoodfacts.org/cgi/product.pl?type=edit&code=${c}`,
    page: `https://world.openfoodfacts.org/product/${c}`,
  };
}
