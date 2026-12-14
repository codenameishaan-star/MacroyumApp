import { compareHealth } from '@/lib/alternatives';
import { ALLERGENS } from '@/lib/diet';
import { getMacroyumScore, getOfficialNutriScore } from '@/lib/macroyum-score';
import { NUTRITION_FACTS, type OffProduct } from '@/lib/open-food-facts';
import { isLiquid } from '@/lib/portions';
import { humanizeTag, tasteTraitLabels } from '@/lib/taste-match';

/**
 * Two products side by side, row by row, from their listed data only.
 * `better` marks the side that does better on that row, only where "better" has a clear direction
 * (score, sugars, saturated fat, salt: lower; fibre, protein: higher) and both values are listed.
 */
export type CompareRow = { label: string; a: string; b: string; better?: 'a' | 'b'; why?: string };

const LOWER = new Set(['sugars', 'saturated-fat', 'salt']);
const HIGHER = new Set(['fiber', 'proteins']);
const NOT_LISTED = 'not listed';

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const fmt = (n: number) => String(Number(n.toFixed(Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2)));

function allergenText(p: OffProduct): string {
  if (!(p.ingredients_tags ?? []).length && !(p.allergens_tags ?? []).length) return NOT_LISTED;
  const label = (t: string) => ALLERGENS.find((a) => a.tag === t)?.label ?? humanizeTag(t);
  const contains = (p.allergens_tags ?? []).map(label);
  const traces = (p.traces_tags ?? []).map(label);
  const parts = [contains.length ? contains.join(', ') : 'None listed', traces.length ? `may contain ${traces.join(', ')}` : ''];
  return parts.filter(Boolean).join('; ');
}

export function compareRows(a: OffProduct, b: OffProduct): CompareRow[] {
  const rows: CompareRow[] = [];

  const sa = getMacroyumScore(a);
  const sb = getMacroyumScore(b);
  const h = compareHealth(sa, sb);
  const scoreText = (s: typeof sa) => `${s.kind === 'calculated' ? '' : '≈'}${s.score}/100`;
  rows.push({
    label: 'Macroyum score',
    a: scoreText(sa),
    b: scoreText(sb),
    // Same rule as the alternatives: only when the score ranges don't overlap and the food types match.
    better: h.kind === 'healthier' ? 'b' : h.kind === 'not_healthier' ? 'a' : undefined,
    why: h.kind === 'unknown' ? `Not compared: ${h.reason}` : undefined,
  });

  const grade = (p: OffProduct) => {
    const g = getOfficialNutriScore(p);
    return g.kind === 'grade' ? g.grade.toUpperCase() : g.kind === 'not_applicable' ? 'Not applicable' : NOT_LISTED;
  };
  rows.push({ label: 'Nutri-Score', a: grade(a), b: grade(b) });

  // Per-100 values are per 100 g for foods and per 100 ml for drinks: only mark a side when both use the same basis.
  const la = isLiquid(a);
  const sameBasis = la !== undefined && la === isLiquid(b);
  const basis = sameBasis ? (la ? '100 ml' : '100 g') : '100 g/ml';
  for (const { key, label, unit } of NUTRITION_FACTS) {
    if (key === 'energy-kj') continue;
    const va = num(a.nutriments?.[`${key}_100g`]);
    const vb = num(b.nutriments?.[`${key}_100g`]);
    let better: 'a' | 'b' | undefined;
    if (sameBasis && va !== undefined && vb !== undefined && va !== vb) {
      if (LOWER.has(key)) better = va < vb ? 'a' : 'b';
      if (HIGHER.has(key)) better = va > vb ? 'a' : 'b';
    }
    const word = LOWER.has(key) ? 'lower' : 'higher';
    rows.push({
      label: `${label} per ${basis}`,
      a: va === undefined ? NOT_LISTED : `${fmt(va)} ${unit}`,
      b: vb === undefined ? NOT_LISTED : `${fmt(vb)} ${unit}`,
      better,
      why: better ? `${word} ${label.toLowerCase()}` : undefined,
    });
  }

  rows.push({ label: 'Allergens', a: allergenText(a), b: allergenText(b) });
  const taste = (p: OffProduct) => tasteTraitLabels(p).join(', ') || NOT_LISTED;
  rows.push({ label: 'Taste words in its data', a: taste(a), b: taste(b) });
  return rows;
}
