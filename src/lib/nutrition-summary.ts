import type { AgeGroup } from '@/lib/app-prefs';
import type { FoodLog } from '@/lib/food-log';
import type { MacroyumScore } from '@/lib/macroyum-score';
import { NUTRIENT_KEYS, NUTRIENTS, type NutrientInfo } from '@/lib/nutrient-references';
import type { OffProduct } from '@/lib/open-food-facts';
import { FOOD_KIND_LABELS, FOOD_KINDS, type FoodKind, parseFoodKind } from '@/lib/product-photo';

/**
 * Daily Health: nutrient totals and a score for a calendar period, from the user's own logs only.
 * Rules: a nutrient counts for an entry only when the entry has an amount and the product data lists
 * that nutrient; anything else is unknown, never zero. Comparisons with references only for adults (19+).
 */

// ---------- What is saved with each log ----------

/** Product nutrition as Open Food Facts listed it when the food was logged (grams per 100 g/ml or per serving). */
export type NutritionSnapshot = {
  /** Whether values are per 100 g or per 100 ml; missing when the data doesn't say. */
  basis?: 'g' | 'ml';
  per100: Record<string, number>;
  perServing: Record<string, number>;
  /** Serving size in g/ml (same unit as basis), when listed. */
  servingQty?: number;
  /** Macroyum score at logging time, and how it was worked out. */
  score?: number;
  scoreKind?: MacroyumScore['kind'];
};

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** Picks the listed values of the summary nutrients. Missing values are left out, never set to 0. */
export function nutritionSnapshot(product: OffProduct, basis: 'g' | 'ml' | undefined, score?: MacroyumScore): NutritionSnapshot {
  const n = product.nutriments ?? {};
  const per100: Record<string, number> = {};
  const perServing: Record<string, number> = {};
  for (const key of NUTRIENT_KEYS) {
    const a = num(n[`${key}_100g`]);
    const b = num(n[`${key}_serving`]);
    if (a !== undefined) per100[key] = a;
    if (b !== undefined) perServing[key] = b;
  }
  // Energy listed only in kJ: convert with the standard factor (1 kcal = 4.184 kJ).
  const kj100 = num(n['energy-kj_100g']);
  const kjServing = num(n['energy-kj_serving']);
  if (per100['energy-kcal'] === undefined && kj100 !== undefined) per100['energy-kcal'] = kj100 / 4.184;
  if (perServing['energy-kcal'] === undefined && kjServing !== undefined) perServing['energy-kcal'] = kjServing / 4.184;
  const snap: NutritionSnapshot = { per100, perServing };
  if (basis) snap.basis = basis;
  const sq = num((product as { serving_quantity?: unknown }).serving_quantity);
  const squ = String((product as { serving_quantity_unit?: unknown }).serving_quantity_unit ?? basis ?? '').toLowerCase();
  if (sq && sq > 0 && basis && squ === basis) snap.servingQty = sq;
  if (score) {
    snap.score = score.score;
    snap.scoreKind = score.kind;
  }
  return snap;
}

export function parseSnapshot(raw: any): NutritionSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const values = (o: any) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => NUTRIENT_KEYS.includes(k) && num(v) !== undefined)) as Record<string, number>;
  const snap: NutritionSnapshot = { per100: values(raw.per100), perServing: values(raw.perServing) };
  if (raw.basis === 'g' || raw.basis === 'ml') snap.basis = raw.basis;
  if (num(raw.servingQty)) snap.servingQty = raw.servingQty;
  if (num(raw.score) !== undefined && raw.score <= 100) snap.score = raw.score;
  if (['calculated', 'estimate', 'provisional'].includes(raw.scoreKind)) snap.scoreKind = raw.scoreKind;
  return snap;
}

/** Amount of one nutrient (Open Food Facts units: grams, or kcal) in a logged entry, or undefined when it can't be known. */
export function nutrientInLog(log: FoodLog, snap: NutritionSnapshot | undefined, key: string): number | undefined {
  const p = log.portion;
  if (!snap || !p || log.source !== 'product') return undefined;
  if (p.unit === 'serving') {
    if (snap.perServing[key] !== undefined) return snap.perServing[key] * p.amount;
    if (snap.servingQty && snap.per100[key] !== undefined) return (snap.per100[key] * snap.servingQty * p.amount) / 100;
    return undefined;
  }
  // Grams or millilitres: only with values per 100 of the same unit (no density guess).
  if (snap.basis !== p.unit || snap.per100[key] === undefined) return undefined;
  return (snap.per100[key] * p.amount) / 100;
}

// ---------- Calendar periods (local time) ----------

export type PeriodKind = 'day' | 'week' | 'month' | 'year';
export type Period = { kind: PeriodKind; start: Date; end: Date };

/** The period containing `date`. Weeks run Monday to Sunday. `end` is exclusive (midnight after the last day). */
export function periodOf(kind: PeriodKind, date: Date): Period {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  let start: Date;
  let end: Date;
  if (kind === 'day') {
    start = d;
    end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  } else if (kind === 'week') {
    const back = (d.getDay() + 6) % 7; // Monday = 0
    start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  } else if (kind === 'month') {
    start = new Date(d.getFullYear(), d.getMonth(), 1);
    end = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  } else {
    start = new Date(d.getFullYear(), 0, 1);
    end = new Date(d.getFullYear() + 1, 0, 1);
  }
  return { kind, start, end };
}

export function shiftPeriod(p: Period, by: number): Period {
  const s = p.start;
  const anchor =
    p.kind === 'day'
      ? new Date(s.getFullYear(), s.getMonth(), s.getDate() + by)
      : p.kind === 'week'
        ? new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7 * by)
        : p.kind === 'month'
          ? new Date(s.getFullYear(), s.getMonth() + by, 1)
          : new Date(s.getFullYear() + by, 0, 1);
  return periodOf(p.kind, anchor);
}

/** Calendar days in the period (DST-safe), and how many of them have started by `now`. */
export function periodDays(p: Period, now = new Date()): { total: number; elapsed: number } {
  let total = 0;
  let elapsed = 0;
  for (let d = new Date(p.start); d < p.end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    total++;
    if (d <= now) elapsed++;
  }
  return { total, elapsed };
}

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "2026-12-07" → local midnight that day. */
export function parseDayKey(s: string | undefined): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '');
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? undefined : d;
}

// ---------- Summary ----------

export type Assessment = 'met' | 'below' | 'nearLimit' | 'withinLimit' | 'insufficient' | 'info' | 'notCompared';

export type NutrientSummary = {
  info: NutrientInfo;
  /** Total of known values, in the nutrient's display unit. A lower bound when some entries are unknown. */
  total: number;
  /** Average per day with logs, display unit. */
  perLoggedDay: number;
  /** Entries in the period whose amount of this nutrient is known / all entries. */
  known: number;
  entries: number;
  /** Known values that rest on a photo-estimated amount. */
  estimated: number;
  assessment: Assessment;
};

export type PeriodSummary = {
  period: Period;
  days: { total: number; elapsed: number; logged: number };
  entries: number;
  /** Entries usable for nutrients: products with an amount and nutrition data. */
  withAmount: number;
  withoutAmount: number;
  ownOrMeal: number;
  noData: number;
  estimatedAmounts: number;
  nutrients: NutrientSummary[];
  score?: { value: number; scored: number; confidence: 'high' | 'medium' | 'low'; estimatedOrProvisional: number };
};

/** At least this share of entries must have a nutrient's value before low intake is suggested. */
export const MIN_COVERAGE = 0.8;
/** Within this share of a limit counts as "near". */
const NEAR_LIMIT = 0.9;

export function summarizePeriod(
  logs: readonly FoodLog[],
  snapshots: (log: FoodLog) => NutritionSnapshot | undefined,
  period: Period,
  ageGroup: AgeGroup | undefined,
  now = new Date()
): PeriodSummary {
  const inPeriod = logs.filter((l) => {
    const t = new Date(l.eatenAt);
    return t >= period.start && t < period.end;
  });
  const loggedDays = new Set(inPeriod.map((l) => dayKey(new Date(l.eatenAt)))).size;
  const days = { ...periodDays(period, now), logged: loggedDays };
  const ownOrMeal = inPeriod.filter((l) => l.source !== 'product').length;
  const products = inPeriod.filter((l) => l.source === 'product');
  const withoutAmount = products.filter((l) => !l.portion).length;
  const noData = products.filter((l) => l.portion && !snapshots(l)).length;
  const usable = products.filter((l) => l.portion && snapshots(l));

  const nutrients: NutrientSummary[] = NUTRIENTS.map((info) => {
    let total = 0;
    let known = 0;
    let estimated = 0;
    for (const l of usable) {
      const v = nutrientInLog(l, snapshots(l), info.key);
      if (v === undefined) continue;
      total += v * info.factor;
      known++;
      if (l.estimated) estimated++;
    }
    const entries = inPeriod.length;
    const perLoggedDay = loggedDays ? total / loggedDays : 0;
    return { info, total, perLoggedDay, known, entries, estimated, assessment: assess(info, perLoggedDay, known, entries, ageGroup) };
  });

  const scored = usable.filter((l) => snapshots(l)?.score !== undefined);
  let score: PeriodSummary['score'];
  if (scored.length > 0) {
    const value = Math.round(scored.reduce((sum, l) => sum + snapshots(l)!.score!, 0) / scored.length);
    const share = scored.length / inPeriod.length;
    const estimatedOrProvisional = scored.filter((l) => l.estimated || snapshots(l)!.scoreKind !== 'calculated').length;
    // Lower confidence when few entries could be scored, or many rest on estimates.
    const confidence = share >= 0.8 && estimatedOrProvisional / scored.length <= 0.25 ? 'high' : share >= 0.5 ? 'medium' : 'low';
    score = { value, scored: scored.length, confidence, estimatedOrProvisional };
  }

  return {
    period,
    days,
    entries: inPeriod.length,
    withAmount: usable.length,
    withoutAmount,
    ownOrMeal,
    noData,
    estimatedAmounts: inPeriod.filter((l) => l.estimated).length,
    nutrients,
    score,
  };
}

/**
 * Compares the average per logged day with the reference — never a diagnosis:
 * - no logs, or under 80% of entries with this nutrient's value → insufficient (can't tell low from missing)
 * - a limit can still be shown as near/above with partial data, since the known total is a minimum
 * - only for users who said they are 19 or older; otherwise not compared
 */
export function assess(info: NutrientInfo, perLoggedDay: number, known: number, entries: number, ageGroup: AgeGroup | undefined): Assessment {
  if (info.kind === 'info' || info.reference === undefined) return 'info';
  if (ageGroup !== 'adult') return 'notCompared';
  if (entries === 0 || known === 0) return 'insufficient';
  const coverage = known / entries;
  if (info.kind === 'limit') {
    if (perLoggedDay >= info.reference * NEAR_LIMIT) return 'nearLimit';
    return coverage >= MIN_COVERAGE ? 'withinLimit' : 'insufficient';
  }
  if (coverage < MIN_COVERAGE) return 'insufficient';
  return perLoggedDay >= info.reference ? 'met' : 'below';
}

/** A comparison with the previous period is shown only when both have logs on at least 2 days (1 for days). */
export function comparable(a: PeriodSummary, b: PeriodSummary): boolean {
  const min = a.period.kind === 'day' ? 1 : 2;
  return a.days.logged >= min && b.days.logged >= min;
}

// ---------- Variety ----------

export type Variety = {
  /** Different foods logged: products by barcode, own entries by name, and each ingredient of a meal. */
  foods: number;
  /** Food groups seen, from each entry's food type. Generic "Food" and water aren't counted as groups. */
  groups: { kind: FoodKind; label: string }[];
};

/** How varied the logged foods were in a period. Counts only; there's no target. */
export function varietyOf(logs: readonly FoodLog[], period: Period): Variety {
  const inPeriod = logs.filter((l) => {
    const t = new Date(l.eatenAt);
    return t >= period.start && t < period.end;
  });
  const foods = new Set<string>();
  const kinds = new Set<FoodKind>();
  for (const l of inPeriod) {
    // Same grouping rule as foodKey() in food-log.ts.
    if (l.source === 'meal' && l.items?.length) {
      for (const i of l.items) foods.add(i.barcode ? `code:${i.barcode}` : `custom:${i.name.trim().toLowerCase()}`);
    } else {
      foods.add(l.barcode ? `code:${l.barcode}` : `${l.source}:${l.name.trim().toLowerCase()}`);
    }
    const kind = parseFoodKind(l.foodKind);
    if (kind !== 'food' && kind !== 'water') kinds.add(kind);
  }
  return {
    foods: foods.size,
    groups: FOOD_KINDS.filter((k) => kinds.has(k)).map((kind) => ({ kind, label: FOOD_KIND_LABELS[kind] })),
  };
}
