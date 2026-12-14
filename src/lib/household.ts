import type { Diet } from '@/lib/app-prefs';
import { ALLERGENS, dietFlags, type DietFlag } from '@/lib/diet';
import { createLocalStore, newId } from '@/lib/local-store';
import type { OffProduct } from '@/lib/open-food-facts';

/**
 * Household members (family, friends you shop for), each with their own allergies and foods to avoid.
 * Kept only on this phone: details about other people never go to the account or anywhere else.
 */
export type MemberDiet = Pick<Diet, 'vegetarian' | 'vegan' | 'allergens' | 'customAvoid'>;
export type Member = { id: string; name: string; diet: MemberDiet };

export const MAX_MEMBERS = 8;
export const MAX_NAME_LENGTH = 30;
const MAX_CUSTOM = 30;
const ALLERGEN_TAGS = new Set(ALLERGENS.map((a) => a.tag));

const strings = (v: unknown, keep: (s: string) => boolean, max: number) =>
  Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && keep(s.trim())).map((s) => s.trim()))].slice(0, max) : [];

/** Reads saved members, dropping anything malformed. */
export function parseMembers(data: unknown): Member[] {
  const list = Array.isArray((data as any)?.members) ? (data as any).members : [];
  const out: Member[] = [];
  for (const m of list) {
    const name = typeof m?.name === 'string' ? m.name.trim().slice(0, MAX_NAME_LENGTH) : '';
    if (typeof m?.id !== 'string' || !name) continue;
    const d = m.diet ?? {};
    out.push({
      id: m.id,
      name,
      diet: {
        vegetarian: d.vegetarian === true,
        vegan: d.vegan === true,
        allergens: strings(d.allergens, (s) => ALLERGEN_TAGS.has(s), ALLERGENS.length),
        customAvoid: strings(d.customAvoid, (s) => s.length > 0 && s.length <= 40, MAX_CUSTOM),
      },
    });
    if (out.length >= MAX_MEMBERS) break;
  }
  return out;
}

const store = createLocalStore<{ members: Member[] }>('household', { members: [] }, (d) => ({ members: parseMembers(d) }));
export const useHousehold = store.use;

/** Adds a member, or replaces the one with the same id. */
export function saveMember(member: Omit<Member, 'id'> & { id?: string }) {
  const clean = parseMembers({ members: [{ ...member, id: member.id ?? newId() }] })[0];
  if (!clean) return Promise.resolve();
  return store.update(({ members }) => {
    const i = members.findIndex((m) => m.id === clean.id);
    if (i >= 0) return { members: members.map((m) => (m.id === clean.id ? clean : m)) };
    return { members: members.length >= MAX_MEMBERS ? members : [...members, clean] };
  });
}

export function removeMember(id: string) {
  return store.update(({ members }) => ({ members: members.filter((m) => m.id !== id) }));
}

export function hasRules(d: MemberDiet) {
  return d.vegetarian || d.vegan || d.allergens.length > 0 || d.customAvoid.length > 0;
}

/**
 * One member's result for a product, from the same checks as the user's own (diet.ts).
 * `level` is the most serious flag; `lines` are the flags worth reading (everything that isn't a plain "ok").
 */
export function memberCheck(product: OffProduct, member: Member): { level: DietFlag['level']; lines: string[] } {
  const flags = dietFlags(product, { ...member.diet, goals: [] });
  const order: DietFlag['level'][] = ['conflict', 'caution', 'unknown', 'ok'];
  const level = order.find((l) => flags.some((f) => f.level === l)) ?? 'ok';
  const lines = flags.filter((f) => f.level !== 'ok').map((f) => f.text);
  return { level, lines: lines.length ? lines : ['No listed conflicts — still check the package'] };
}
