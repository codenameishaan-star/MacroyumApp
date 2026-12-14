import type { OffProduct } from '@/lib/open-food-facts';
import { servingQuantity } from '@/lib/portions';

/**
 * Checks nutrition claims printed on the pack (Open Food Facts `labels_tags`) against the US FDA definitions
 * in 21 CFR 101.54, 101.60, 101.61 and 101.62 (text checked on ecfr.gov, Dec 2026).
 *
 * The FDA measures most claims per "reference amount customarily consumed" (RACC), a serving size it sets per
 * type of food that Open Food Facts doesn't list. These checks use the pack's own listed serving instead, plus the
 * FDA's extra per-50 g test for small servings (30 g or less). Results are never an accusation: "meets", "doesn't
 * meet" (with the value and the limit) or "can't confirm" with the reason.
 */
export type ClaimResult = {
  tag: string;
  claim: string;
  status: 'meets' | 'does_not_meet' | 'cannot_confirm';
  detail: string;
  source: string;
};

type Values = {
  serving?: { amount: number; unit: 'g' | 'ml' };
  /** Per labeled serving. */
  s: (key: string) => number | undefined;
  /** Per 100 g/ml. */
  p100: (key: string) => number | undefined;
};

type Rule = { tags: string[]; claim: string; source: string; check: (v: Values) => Omit<ClaimResult, 'tag' | 'claim' | 'source'> };

const DV = { fiber: 28, proteins: 50 }; // 21 CFR 101.9(c)(9), adults and children 4+

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const g = (n: number) => `${Number(n.toFixed(n >= 10 ? 1 : 2))} g`;
const mg = (n: number) => `${Math.round(n)} mg`;
const kcal = (n: number) => `${Math.round(n)} kcal`;
const NO_SERVING = { status: 'cannot_confirm' as const, detail: 'No serving size is listed, so the per-serving rule can’t be checked.' };
const notListed = (what: string) => ({ status: 'cannot_confirm' as const, detail: `${what} isn’t listed for this product.` });

/** "Less than" or "at most" a limit, per serving, plus the per-50 g test for small servings when `small50` is set. */
function limit(v: Values, key: string, what: string, max: number, strict: boolean, fmt: (n: number) => string, small50 = false) {
  if (!v.serving) return NO_SERVING;
  const value = v.s(key);
  if (value === undefined) return notListed(what);
  const ok = (x: number) => (strict ? x < max : x <= max);
  const rule = `${strict ? 'less than' : 'at most'} ${fmt(max)}`;
  if (!ok(value)) return { status: 'does_not_meet' as const, detail: `${what}: ${fmt(value)} per serving; the FDA rule is ${rule}.` };
  if (small50 && v.serving.amount <= 30) {
    if (v.serving.unit !== 'g') return { status: 'cannot_confirm' as const, detail: `${fmt(value)} per serving, but small servings also need a per-50 g check, which can’t be done for a drink measured in ml.` };
    const per100 = v.p100(key);
    if (per100 === undefined) return { status: 'cannot_confirm' as const, detail: `${fmt(value)} per serving, but the per-50 g check for small servings needs the per-100 g value, which isn’t listed.` };
    if (!ok(per100 / 2)) return { status: 'does_not_meet' as const, detail: `${what}: ${fmt(per100 / 2)} per 50 g. For small servings the FDA rule (${rule}) also applies per 50 g.` };
  }
  return { status: 'meets' as const, detail: `${what}: ${fmt(value)} per serving (rule: ${rule}).` };
}

/** "Good source" (10% of the Daily Value or more) and "high" (20% or more), per serving. */
function atLeast(v: Values, key: 'fiber' | 'proteins', what: string, share: number, note?: string) {
  if (!v.serving) return NO_SERVING;
  const value = v.s(key);
  if (value === undefined) return notListed(what);
  const pct = Math.round((value / DV[key]) * 100);
  // Small tolerance: 28 * 0.1 is 2.8000000000000003 in floating point.
  if (value / DV[key] < share - 1e-9) return { status: 'does_not_meet' as const, detail: `${what}: ${g(value)} per serving (${pct}% of the ${DV[key]} g Daily Value); the FDA rule is at least ${Math.round(share * 100)}%.` };
  // Protein claims use protein corrected for quality (PDCAAS, 101.9(c)(7)), which isn't listed: the listed amount is an upper bound.
  if (note) return { status: 'cannot_confirm' as const, detail: `${what}: ${g(value)} per serving (${pct}% of the Daily Value). ${note}` };
  return { status: 'meets' as const, detail: `${what}: ${g(value)} per serving (${pct}% of the ${DV[key]} g Daily Value; rule: at least ${Math.round(share * 100)}%).` };
}

const PROTEIN_NOTE = 'The FDA counts protein adjusted for its quality, which isn’t listed, so this can’t be confirmed from the label values.';
const NOT_FDA = (detail: string) => () => ({ status: 'cannot_confirm' as const, detail });

export const RULES: Rule[] = [
  { tags: ['en:no-fat'], claim: 'Fat free', source: '21 CFR 101.62(b)(1)', check: (v) => limit(v, 'fat', 'Fat', 0.5, true, g) },
  { tags: ['en:low-fat'], claim: 'Low fat', source: '21 CFR 101.62(b)(2)', check: (v) => limit(v, 'fat', 'Fat', 3, false, g, true) },
  {
    tags: ['en:no-saturated-fat'],
    claim: 'Saturated fat free',
    source: '21 CFR 101.62(c)(1)',
    check: (v) => {
      const sat = limit(v, 'saturated-fat', 'Saturated fat', 0.5, true, g);
      if (sat.status !== 'meets') return sat;
      const trans = limit(v, 'trans-fat', 'Trans fat', 0.5, true, g);
      return trans.status === 'meets' ? sat : { ...trans, detail: `${sat.detail} ${trans.detail} The rule also needs trans fat under 0.5 g.` };
    },
  },
  {
    tags: ['en:low-saturated-fat'],
    claim: 'Low saturated fat',
    source: '21 CFR 101.62(c)(2)',
    check: (v) => {
      const sat = limit(v, 'saturated-fat', 'Saturated fat', 1, false, g);
      if (sat.status !== 'meets') return sat;
      const fat = v.s('saturated-fat')!;
      const energy = v.s('energy-kcal');
      if (energy === undefined) return { status: 'cannot_confirm', detail: `${sat.detail} The rule also limits saturated fat to 15% of calories, and calories aren’t listed.` };
      const share = energy > 0 ? ((fat * 9) / energy) * 100 : 0;
      return share <= 15
        ? { status: 'meets', detail: `${sat.detail} ${Math.round(share)}% of calories from saturated fat (rule: at most 15%).` }
        : { status: 'does_not_meet', detail: `${Math.round(share)}% of calories come from saturated fat; the FDA rule is at most 15%.` };
    },
  },
  // 101.61(c)(1): "salt free" only if the food is "sodium free".
  { tags: ['en:no-sodium', 'en:no-salt'], claim: 'Sodium free / salt free', source: '21 CFR 101.61(b)(1), (c)(1)', check: (v) => limit(v, 'sodium-mg', 'Sodium', 5, true, mg) },
  { tags: ['en:very-low-sodium'], claim: 'Very low sodium', source: '21 CFR 101.61(b)(2)', check: (v) => limit(v, 'sodium-mg', 'Sodium', 35, false, mg, true) },
  { tags: ['en:low-sodium'], claim: 'Low sodium', source: '21 CFR 101.61(b)(4)', check: (v) => limit(v, 'sodium-mg', 'Sodium', 140, false, mg, true) },
  { tags: ['en:low-salt', 'en:very-low-salt'], claim: 'Low salt', source: '21 CFR 101.61(c)', check: NOT_FDA('“Salt” isn’t the same as sodium for the FDA, and “low salt” isn’t one of its defined claims, so there’s no rule to check it against.') },
  { tags: ['en:no-sugar'], claim: 'Sugar free', source: '21 CFR 101.60(c)(1)', check: (v) => limit(v, 'sugars', 'Sugars', 0.5, true, g) },
  { tags: ['en:no-added-sugar'], claim: 'No added sugar', source: '21 CFR 101.60(c)(2)', check: NOT_FDA('This depends on what was added during processing, not on nutrition values, so it can’t be checked here.') },
  { tags: ['en:low-energy'], claim: 'Low calorie', source: '21 CFR 101.60(b)(2)', check: (v) => limit(v, 'energy-kcal', 'Energy', 40, false, kcal, true) },
  { tags: ['en:source-of-fibre'], claim: 'Good source of fiber', source: '21 CFR 101.54(c)', check: (v) => atLeast(v, 'fiber', 'Fiber', 0.1) },
  { tags: ['en:high-fibres'], claim: 'High fiber', source: '21 CFR 101.54(b)', check: (v) => atLeast(v, 'fiber', 'Fiber', 0.2) },
  { tags: ['en:source-of-proteins'], claim: 'Good source of protein', source: '21 CFR 101.54(c)', check: (v) => atLeast(v, 'proteins', 'Protein', 0.1, PROTEIN_NOTE) },
  { tags: ['en:high-proteins'], claim: 'High protein', source: '21 CFR 101.54(b)', check: (v) => atLeast(v, 'proteins', 'Protein', 0.2, PROTEIN_NOTE) },
];

function valuesOf(product: OffProduct): Values {
  const n = product.nutriments ?? {};
  const serving = servingQuantity(product);
  const p100 = (key: string) => {
    // Sodium in mg: OFF lists sodium in g, or salt (sodium = salt / 2.5, the conversion OFF itself uses).
    if (key === 'sodium-mg') {
      const sodium = num(n.sodium_100g) ?? (num(n.salt_100g) !== undefined ? num(n.salt_100g)! / 2.5 : undefined);
      return sodium === undefined ? undefined : sodium * 1000;
    }
    return num(n[`${key}_100g`]);
  };
  const s = (key: string) => {
    if (key === 'sodium-mg') {
      const listed = num(n.sodium_serving) ?? (num(n.salt_serving) !== undefined ? num(n.salt_serving)! / 2.5 : undefined);
      if (listed !== undefined) return listed * 1000;
    } else {
      const listed = num(n[`${key}_serving`]);
      if (listed !== undefined) return listed;
    }
    const per100 = p100(key);
    return per100 !== undefined && serving ? (per100 * serving.amount) / 100 : undefined;
  };
  return { serving, s, p100 };
}

/** Results for every pack claim this product lists that has a rule (or a known reason it can't be checked). */
export function checkClaims(product: OffProduct): ClaimResult[] {
  const labels = new Set(product.labels_tags ?? []);
  const values = valuesOf(product);
  return RULES.filter((r) => r.tags.some((t) => labels.has(t))).map((r) => ({
    tag: r.tags.find((t) => labels.has(t))!,
    claim: r.claim,
    source: r.source,
    ...r.check(values),
  }));
}
