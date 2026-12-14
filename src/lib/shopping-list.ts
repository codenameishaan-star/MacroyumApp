import { createLocalStore, newId } from '@/lib/local-store';

/**
 * Shopping list, kept on this phone. Items added from a product page carry its barcode,
 * so scanning that product in the store ticks it off. Typed-in items are ticked by hand.
 */
export type ListItem = { id: string; name: string; barcode?: string; addedAt: string; done: boolean };

export const MAX_ITEMS = 200;
export const MAX_ITEM_NAME = 80;

export function parseItems(data: unknown): ListItem[] {
  const list = Array.isArray((data as any)?.items) ? (data as any).items : [];
  const out: ListItem[] = [];
  for (const i of list) {
    const name = typeof i?.name === 'string' ? i.name.trim().slice(0, MAX_ITEM_NAME) : '';
    if (typeof i?.id !== 'string' || !name || typeof i.addedAt !== 'string' || Number.isNaN(Date.parse(i.addedAt))) continue;
    const barcode = typeof i.barcode === 'string' && /^\d{8,14}$/.test(i.barcode) ? i.barcode : undefined;
    out.push({ id: i.id, name, ...(barcode ? { barcode } : {}), addedAt: i.addedAt, done: i.done === true });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

type ListState = { items: ListItem[] };
const store = createLocalStore<ListState>('shopping-list', { items: [] }, (d) => ({ items: parseItems(d) }));
export const useShoppingList = store.use;

// Pure steps (tested), then the store calls that apply them.

/** Adds an item at the top. A product already open on the list isn't added twice. Returns the same state when full. */
export function withItem(state: ListState, name: string, barcode?: string, now = new Date()): ListState {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, MAX_ITEM_NAME);
  if (!clean || state.items.length >= MAX_ITEMS) return state;
  if (barcode && state.items.some((i) => i.barcode === barcode && !i.done)) return state;
  const item: ListItem = { id: newId(), name: clean, ...(barcode ? { barcode } : {}), addedAt: now.toISOString(), done: false };
  return { items: [item, ...state.items] };
}

/** The open item for this barcode, if there is one. */
export function openItemFor(state: ListState, barcode: string): ListItem | undefined {
  return state.items.find((i) => i.barcode === barcode && !i.done);
}

export function withDone(state: ListState, id: string, done: boolean): ListState {
  return { items: state.items.map((i) => (i.id === id ? { ...i, done } : i)) };
}

export const addItem = (name: string, barcode?: string) => store.update((s) => withItem(s, name, barcode));
export const setDone = (id: string, done: boolean) => store.update((s) => withDone(s, id, done));
export const removeItem = (id: string) => store.update((s) => ({ items: s.items.filter((i) => i.id !== id) }));
export const clearDone = () => store.update((s) => ({ items: s.items.filter((i) => !i.done) }));

/** Ticks off the open item for a scanned barcode. Resolves to its id (for Undo), or undefined if it wasn't on the list. */
export async function tickScanned(barcode: string): Promise<string | undefined> {
  await store.ensureLoaded();
  const item = openItemFor(store.get().value, barcode);
  if (item) await setDone(item.id, true);
  return item?.id;
}
