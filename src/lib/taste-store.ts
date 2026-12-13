import { useSyncExternalStore } from 'react';

import type { Taste } from '@/components/taste-chip';

/**
 * The user's own taste input, shared across screens:
 * - preferences: what they crave (Home → "Your taste")
 * - notes: how a specific product tastes to them (per barcode)
 *
 * Kept in memory while the app is open; not saved to the device yet.
 */

export type TasteState = {
  preferences: readonly Taste[];
  notes: ReadonlyMap<string, readonly Taste[]>;
};

let state: TasteState = { preferences: [], notes: new Map() };
const listeners = new Set<() => void>();

function setState(next: TasteState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function toggle(list: readonly Taste[], taste: Taste): Taste[] {
  return list.includes(taste) ? list.filter((t) => t !== taste) : [...list, taste];
}

export function toggleTastePreference(taste: Taste) {
  setState({ ...state, preferences: toggle(state.preferences, taste) });
}

export function toggleTasteNote(barcode: string, taste: Taste) {
  const notes = new Map(state.notes);
  notes.set(barcode, toggle(state.notes.get(barcode) ?? [], taste));
  setState({ ...state, notes });
}

export function useTasteState(): TasteState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

const EMPTY: readonly Taste[] = [];

export function notesFor(tasteState: TasteState, barcode: string | undefined): readonly Taste[] {
  return (barcode && tasteState.notes.get(barcode)) || EMPTY;
}
