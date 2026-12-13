import { useSyncExternalStore } from 'react';

import { MAX_MEAL_ITEMS, type MealItem, type Portion, type SavedMeal } from '@/lib/food-log';

/**
 * The home-cooked meal being put together (in memory, this session only).
 * The meal screen edits it; search in "meal" mode adds ingredients to it.
 */

export type MealDraft = { savedId?: string; name: string; items: MealItem[] };

let draft: MealDraft = { name: '', items: [] };
const listeners = new Set<() => void>();

function set(next: MealDraft) {
  draft = next;
  listeners.forEach((l) => l());
}

export function useMealDraft(): MealDraft {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => draft,
    () => draft
  );
}

export function getMealDraft() {
  return draft;
}

export function startMealDraft(from?: SavedMeal) {
  set(from ? { savedId: from.id, name: from.name, items: from.items.map((i) => ({ ...i })) } : { name: '', items: [] });
}

export function setMealName(name: string) {
  set({ ...draft, name: name.slice(0, 100) });
}

/** Adds an ingredient; the same product twice is merged into one line. Returns false when the meal is full. */
export function addMealItem(item: MealItem): boolean {
  if (item.barcode && draft.items.some((i) => i.barcode === item.barcode)) return true;
  if (draft.items.length >= MAX_MEAL_ITEMS) return false;
  set({ ...draft, items: [...draft.items, { ...item, name: item.name.trim().slice(0, 200) }] });
  return true;
}

export function setMealItemPortion(index: number, portion: Portion | undefined) {
  set({ ...draft, items: draft.items.map((i, n) => (n === index ? { ...i, portion } : i)) });
}

export function removeMealItem(index: number) {
  set({ ...draft, items: draft.items.filter((_, n) => n !== index) });
}
