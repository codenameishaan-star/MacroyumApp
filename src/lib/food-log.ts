import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/lib/auth';
import { getFirebaseApp } from '@/lib/firebase';
import { deleteAllKeptPhotos, deleteKeptPhoto } from '@/lib/food-photos';
import type { OffProduct } from '@/lib/open-food-facts';
import { typicalValuesFor } from '@/lib/alternatives';
import { getMacroyumScore } from '@/lib/macroyum-score';
import { nutritionSnapshot, parseSnapshot, type NutritionSnapshot } from '@/lib/nutrition-summary';
import { isLiquid } from '@/lib/portions';
import { foodKind, productPhotoUrl } from '@/lib/product-photo';
import { loadOutbox, markOutbox, outboxEntries, outboxEntry, putOutbox, removeOutbox, subscribeOutbox, type FailReason } from '@/lib/log-outbox';
import { tasteTraits, type TraitId } from '@/lib/taste-match';

/**
 * Food logs and eating-habit settings, saved only under the signed-in user's own
 * account in Firestore:
 *   users/{uid}/foodLogs/{logId}   one eaten food each
 *   users/{uid}  field `habits`    notification settings and taste traits the user hid
 *   users/{uid}  field `meals`     home-cooked meals the user saved for reuse
 * `firestore.rules` lets each user read, change and delete only their own data.
 * Nothing here is shared with other users or third parties.
 */

/** How much was eaten: servings (of the package's serving size, or the user's usual portion), grams or millilitres. */
export type PortionUnit = 'serving' | 'g' | 'ml';
export type Portion = { amount: number; unit: PortionUnit };
export const MAX_GRAMS = 5000;

/** One ingredient of a home-cooked meal. `barcode` is empty for an ingredient the user named themselves. */
export type MealItem = { barcode: string; name: string; portion?: Portion };
export type SavedMeal = { id: string; name: string; items: MealItem[] };
export const MAX_MEAL_ITEMS = 30;
export const MAX_SAVED_MEALS = 50;

/** product: picked from Open Food Facts. custom: the user's own entry (no product data). meal: several ingredients. */
export type LogSource = 'product' | 'custom' | 'meal';

export type FoodLog = {
  id: string;
  source: LogSource;
  /** Empty for custom entries and meals. */
  barcode: string;
  name: string;
  brand?: string;
  imageUrl?: string;
  foodKind: string;
  /** Flavor traits the product data states (name, category, ingredients) — never guessed. */
  traits: TraitId[];
  /** Most specific Open Food Facts category, used to find similar foods. */
  category?: string;
  /** When it was eaten (ISO 8601). */
  eatenAt: string;
  /** How much, if the user set it. Older logs only had `servings`, read here as unit 'serving'. */
  portion?: Portion;
  /** The amount was estimated from a photo and not changed by the user. */
  estimated?: boolean;
  /** Ingredients, for meals. */
  items?: MealItem[];
  note?: string;
  /**
   * saved: Firebase confirmed it. saving: written on this phone, waiting for Firebase.
   * failed: not saved to your account (kept on this phone, can be retried). Missing means saved.
   */
  saveState?: 'saved' | 'saving' | 'failed';
  saveIssue?: FailReason;
  /** Product nutrition and score as listed when it was logged (missing for older logs, own entries and meals). */
  nutrition?: NutritionSnapshot;
};

/** What the user can set or correct on a log. */
export type LogDetails = { eatenAt: Date; portion?: Portion; estimated?: boolean; note?: string };
export const MAX_NOTE_LENGTH = 300;
export const MAX_SERVINGS = 20;

export type NotifyFrequency = 'daily' | 'every3days' | 'weekly';
export type HabitSettings = {
  notify: { enabled: boolean; frequency: NotifyFrequency; quietStart: number; quietEnd: number };
  /** Taste traits the user said not to use for suggestions. */
  hiddenTraits: TraitId[];
};
export const DEFAULT_HABITS: HabitSettings = {
  notify: { enabled: false, frequency: 'weekly', quietStart: 21, quietEnd: 8 },
  hiddenTraits: [],
};

const MAX_LOGS_LOADED = 1000;

type LogState =
  | { status: 'signed_out' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; uid: string; logs: FoodLog[]; habits: HabitSettings; meals: SavedMeal[] };

let state: LogState = { status: 'signed_out' };
const listeners = new Set<() => void>();
let unsubscribe: (() => void)[] = [];
let watching: string | null = null;

function setState(next: LogState) {
  state = next;
  listeners.forEach((l) => l());
}

function db() {
  const app = getFirebaseApp();
  if (!app) throw new Error('Firebase isn’t set up in this build.');
  return getFirestore(app);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v : undefined;
}

/** A valid portion, or undefined. */
export function parsePortion(amount: unknown, unit: unknown): Portion | undefined {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return undefined;
  if (unit === 'serving') return amount <= MAX_SERVINGS ? { amount, unit } : undefined;
  if (unit === 'g' || unit === 'ml') return amount <= MAX_GRAMS ? { amount, unit } : undefined;
  return undefined;
}

function parseItems(raw: unknown): MealItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((i: any) => ({ barcode: typeof i?.barcode === 'string' ? i.barcode.slice(0, 32) : '', name: str(i?.name)?.slice(0, 200) ?? '', portion: parsePortion(i?.amount, i?.unit) }))
    .filter((i) => i.name)
    .slice(0, MAX_MEAL_ITEMS);
}

function parseLog(id: string, d: any): FoodLog | null {
  const eatenAt = str(d?.eatenAt);
  const source: LogSource = d?.source === 'custom' || d?.source === 'meal' ? d.source : 'product';
  if (!eatenAt || Number.isNaN(Date.parse(eatenAt)) || (source === 'product' && !str(d?.barcode))) return null;
  const items = source === 'meal' ? parseItems(d.items) : undefined;
  return {
    id,
    source,
    barcode: source === 'product' ? d.barcode : '',
    name: str(d.name) ?? 'Name not listed',
    brand: str(d.brand),
    imageUrl: str(d.imageUrl),
    foodKind: str(d.foodKind) ?? 'food',
    traits: Array.isArray(d.traits) ? d.traits.filter((t: unknown) => typeof t === 'string') : [],
    category: str(d.category),
    eatenAt,
    portion: parsePortion(d.amount, d.unit) ?? parsePortion(d.servings, 'serving'),
    estimated: d.estimated === true ? true : undefined,
    items,
    note: str(d.note)?.slice(0, MAX_NOTE_LENGTH),
    nutrition: source === 'product' ? parseSnapshot(d.nutrition) : undefined,
  };
}

function parseMeals(raw: unknown): SavedMeal[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((m: any) => ({ id: str(m?.id)?.slice(0, 40) ?? '', name: str(m?.name)?.slice(0, 100) ?? '', items: parseItems(m?.items) }))
    .filter((m) => m.id && m.name && m.items.length > 0)
    .slice(0, MAX_SAVED_MEALS);
}

/** Groups logs of the same food: barcode for products, the name for custom entries and meals. */
export function foodKey(log: Pick<FoodLog, 'barcode' | 'name' | 'source'>): string {
  return log.barcode ? `code:${log.barcode}` : `${log.source}:${log.name.trim().toLowerCase()}`;
}

/** "1.5 servings", "150 g". */
export function portionText(p: Portion | undefined): string | undefined {
  if (!p) return undefined;
  const n = Number.isInteger(p.amount) ? String(p.amount) : String(Math.round(p.amount * 10) / 10);
  return p.unit === 'serving' ? `${n} ${p.amount === 1 ? 'serving' : 'servings'}` : `${n} ${p.unit}`;
}

function parseHabits(raw: any): HabitSettings {
  const n = raw?.notify ?? {};
  const hour = (v: unknown, fallback: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 24 ? (v as number) : fallback);
  return {
    notify: {
      enabled: n.enabled === true,
      frequency: ['daily', 'every3days', 'weekly'].includes(n.frequency) ? n.frequency : DEFAULT_HABITS.notify.frequency,
      quietStart: hour(n.quietStart, DEFAULT_HABITS.notify.quietStart),
      quietEnd: hour(n.quietEnd, DEFAULT_HABITS.notify.quietEnd),
    },
    hiddenTraits: Array.isArray(raw?.hiddenTraits) ? raw.hiddenTraits.filter((t: unknown) => typeof t === 'string') : [],
  };
}

function watch(uid: string | null) {
  if (uid === watching) return;
  unsubscribe.forEach((u) => u());
  unsubscribe = [];
  watching = uid;
  if (!uid) return setState({ status: 'signed_out' });
  setState({ status: 'loading' });
  let logs: FoodLog[] | null = null;
  let habits: HabitSettings | null = null;
  let meals: SavedMeal[] = [];
  let retried = false;
  const publish = () => {
    if (!logs || !habits || watching !== uid) return;
    const merged = mergeOutbox(logs, uid);
    setState({ status: 'ready', uid, logs: merged, habits, meals });
    // Once per sign-in: retry entries that weren't confirmed (e.g. the app was closed while offline).
    if (!retried) {
      retried = true;
      for (const l of merged) if (l.saveState === 'failed' && outboxEntry(l.id)) void retrySave(l.id).catch(() => undefined);
    }
  };
  const fail = () => watching === uid && setState({ status: 'error' });
  try {
    const logsQuery = query(collection(db(), 'users', uid, 'foodLogs'), orderBy('eatenAt', 'desc'), limit(MAX_LOGS_LOADED));
    unsubscribe.push(
      onSnapshot(
        logsQuery,
        // Metadata changes too, so a log shown as "not saved yet" updates once the server confirms it.
        { includeMetadataChanges: true },
        (snap) => {
          const confirmedIds: string[] = [];
          logs = snap.docs
            .map((d): FoodLog | null => {
              const l = parseLog(d.id, d.data());
              if (!l) return null;
              // No pending local write: this version came from Firebase, so it's saved.
              if (!d.metadata.hasPendingWrites) {
                confirmedIds.push(d.id);
                return { ...l, saveState: 'saved' };
              }
              return { ...l, saveState: 'saving' };
            })
            .filter((l): l is FoodLog => l !== null);
          void removeOutbox(confirmedIds.filter((id) => outboxEntry(id)));
          publish();
        },
        fail
      ),
      onSnapshot(
        doc(db(), 'users', uid),
        (snap) => {
          habits = parseHabits(snap.data()?.habits);
          meals = parseMeals(snap.data()?.meals);
          publish();
        },
        fail
      )
    );
    unsubscribe.push(subscribeOutbox(publish));
    void loadOutbox().then(publish);
  } catch {
    fail();
  }
}

/** Adds entries Firebase hasn't confirmed: kept on this phone, shown as saving or not saved, newest first. */
function mergeOutbox(logs: FoodLog[], uid: string): FoodLog[] {
  const box = outboxEntries(uid);
  if (box.length === 0) return logs;
  const byId = new Map(box.map((e) => [e.id, e]));
  const merged = logs.map((l) => {
    const e = byId.get(l.id);
    return e && l.saveState !== 'saved' ? { ...l, saveState: e.status, saveIssue: e.reason } : l;
  });
  const shown = new Set(logs.map((l) => l.id));
  for (const e of box) {
    if (shown.has(e.id)) continue;
    const l = parseLog(e.id, e.data);
    if (l) merged.push({ ...l, saveState: e.status, saveIssue: e.reason });
  }
  return merged.sort((a, b) => b.eatenAt.localeCompare(a.eatenAt));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The signed-in user's logs (newest first) and habit settings, kept live. */
export function useFoodLog(): LogState {
  const auth = useAuth();
  const uid = auth.status === 'signed_in' ? auth.user.uid : null;
  useEffect(() => watch(uid), [uid]);
  return useSyncExternalStore(subscribe, () => state, () => state);
}

function requireUid(): string {
  if (state.status !== 'ready') throw new Error('Sign in to log foods.');
  return state.uid;
}

/** What gets saved from a product: only what its data states. */
export function logFieldsFromProduct(product: OffProduct) {
  const name = str(product.product_name) ?? str(product.product_name_en) ?? 'Name not listed';
  const tags = product.categories_tags ?? [];
  const fields: Omit<FoodLog, 'id' | 'eatenAt' | 'source'> = {
    barcode: product.code ?? '',
    name: name.slice(0, 200),
    foodKind: foodKind(product),
    traits: tasteTraits(product)
      // Stated flavors, seasonings and textures only; 'snack', 'canned' etc. describe the product type, not taste.
      .filter((t) => t.stated && t.dimension !== 'preparation')
      .map((t) => t.id),
  };
  const brand = str(product.brands);
  if (brand) fields.brand = brand.slice(0, 200);
  const imageUrl = productPhotoUrl(product, 'small');
  if (imageUrl) fields.imageUrl = imageUrl;
  if (tags.length > 0) fields.category = tags[tags.length - 1];
  // For Daily Health: the listed values as they were when logged, so later database edits don't rewrite history.
  const liquid = isLiquid(product);
  fields.nutrition = nutritionSnapshot(product, liquid === undefined ? undefined : liquid ? 'ml' : 'g', getMacroyumScore(product, typicalValuesFor(product.code ?? '')));
  return fields;
}

function portionFields(p: Portion | undefined, clearMissing: boolean): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  const clear = (k: string) => clearMissing && (fields[k] = deleteField());
  if (p?.unit === 'serving') {
    // Servings keep the original field, so these logs save even before the updated rules are published.
    fields.servings = p.amount;
    clear('amount');
    clear('unit');
  } else if (p) {
    fields.amount = p.amount;
    fields.unit = p.unit;
    clear('servings');
  } else {
    clear('servings');
    clear('amount');
    clear('unit');
  }
  return fields;
}

function detailFields(details: LogDetails, clearMissing: boolean) {
  const note = details.note?.trim().slice(0, MAX_NOTE_LENGTH);
  const portion = details.portion ? parsePortion(details.portion.amount, details.portion.unit) : undefined;
  const fields: Record<string, unknown> = { eatenAt: details.eatenAt.toISOString(), ...portionFields(portion, clearMissing) };
  if (portion && details.estimated) fields.estimated = true;
  else if (clearMissing) fields.estimated = deleteField();
  if (note) fields.note = note;
  else if (clearMissing) fields.note = deleteField();
  return fields;
}

function itemFields(items: MealItem[]) {
  return items.slice(0, MAX_MEAL_ITEMS).map((i) => {
    const out: Record<string, unknown> = { barcode: i.barcode.slice(0, 32), name: i.name.trim().slice(0, 200) };
    const p = i.portion ? parsePortion(i.portion.amount, i.portion.unit) : undefined;
    if (p) Object.assign(out, { amount: p.amount, unit: p.unit });
    return out;
  });
}

/** How long to wait for the server to confirm a save before telling the user. */
export const SAVE_TIMEOUT_MS = 15_000;

/** The server didn't confirm in time. The write stays queued on this phone and may still go through. */
export class SaveTimeoutError extends Error {}

/**
 * Waits for the server to confirm a write, up to SAVE_TIMEOUT_MS. Firestore's promise only settles on
 * the server's answer, so without this a weak or missing connection leaves the user waiting forever.
 */
function confirmed(write: Promise<unknown>, ms = SAVE_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new SaveTimeoutError('Save not confirmed in time.')), ms);
    write.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

/**
 * A new log id, made on the phone. Saving with a fixed id means "Try again" after a timeout
 * rewrites the same entry instead of adding a second one.
 */
export function newLogId(): string {
  return doc(collection(db(), 'users', requireUid(), 'foodLogs')).id;
}

/** A save that wasn't confirmed, and why. The entry stays on this phone (as not saved) until it is. */
export class SaveError extends Error {
  constructor(readonly reason: FailReason) {
    super(`Not saved (${reason})`);
  }
}

/**
 * Writes a new log at users/{uid}/foodLogs/{id} and resolves only when Firebase confirms it.
 * Before writing, the entry is put in this phone's outbox; it leaves the outbox when confirmed.
 */
async function writeNewLog(id: string, data: Record<string, unknown>) {
  const uid = requireUid();
  const ref = doc(db(), 'users', uid, 'foodLogs', id);
  await putOutbox({ id, uid, data, status: 'saving', at: new Date().toISOString() });
  try {
    try {
      await confirmed(setDoc(ref, { ...data, createdAt: serverTimestamp() }));
    } catch (e) {
      // Rules published before Daily Health don't allow the nutrition field: save the log without it
      // (Daily Health then reads that product's current values) rather than failing the whole log.
      if (!isRulesError(e) || !('nutrition' in data)) throw e;
      const { nutrition: _omit, ...rest } = data;
      await confirmed(setDoc(ref, { ...rest, createdAt: serverTimestamp() }));
    }
  } catch (e) {
    const reason = await failReason(e);
    await markOutbox(id, { status: 'failed', reason });
    throw new SaveError(reason);
  }
  await removeOutbox(id);
}

/** Tries an unsaved entry again with the same id and fields, so it can't be saved twice. */
export async function retrySave(id: string) {
  const e = outboxEntry(id);
  if (!e || state.status !== 'ready' || e.uid !== state.uid) return;
  await writeNewLog(id, e.data);
}

async function failReason(e: unknown): Promise<FailReason> {
  if (isRulesError(e)) return 'rules';
  if (e instanceof SaveTimeoutError) return diagnoseFirestore();
  return 'other';
}

/**
 * When Firebase doesn't confirm a save, asks Firestore's public REST endpoint (no account data, a fixed
 * dummy path) whether this project's database answers: a service-level refusal means Cloud Firestore isn't
 * set up for the project; no answer means no connection.
 */
export async function diagnoseFirestore(): Promise<FailReason> {
  const projectId = getFirebaseApp()?.options?.projectId;
  if (!projectId) return 'not_set_up';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/macroyum_connectivity_check/check`, { signal: controller.signal });
    const body = await r.json().catch(() => null);
    const message = String(body?.error?.message ?? '');
    const details: unknown[] = Array.isArray(body?.error?.details) ? body.error.details : [];
    const serviceRefused =
      /permission denied on the service/i.test(message) ||
      /does not exist|has not been used|is disabled/i.test(message) ||
      details.some((d: any) => d?.reason === 'SERVICE_DISABLED' || (d?.reason === 'ACCESS_DENIED' && d?.metadata?.service));
    return serviceRefused ? 'not_set_up' : 'unconfirmed';
  } catch {
    return 'offline';
  } finally {
    clearTimeout(timer);
  }
}

/** Firestore refused the write: usually the updated firestore.rules haven't been published yet. */
export function isRulesError(e: unknown): boolean {
  return (e as { code?: string })?.code === 'permission-denied';
}

/** Saves a confirmed food to the signed-in user's log under `id` (from newLogId); resolves once the server confirms. */
export async function addLog(product: OffProduct, details: LogDetails, id = newLogId()): Promise<string> {
  await writeNewLog(id, { ...logFieldsFromProduct(product), ...detailFields(details, false) });
  return id;
}

/** Logs a product again from an earlier log's saved fields, without needing the product data to load. */
export async function addLogLike(earlier: FoodLog, details: LogDetails, id = newLogId()): Promise<string> {
  const fields: Record<string, unknown> = { barcode: earlier.barcode, name: earlier.name, foodKind: earlier.foodKind, traits: earlier.traits };
  if (earlier.brand) fields.brand = earlier.brand;
  if (earlier.imageUrl) fields.imageUrl = earlier.imageUrl;
  if (earlier.category) fields.category = earlier.category;
  if (earlier.nutrition) fields.nutrition = earlier.nutrition;
  await writeNewLog(id, { ...fields, ...detailFields(details, false) });
  return id;
}

/** The user's own entry for a food that isn't in the database: a name only, no nutrition data. */
export async function addCustomLog(name: string, details: LogDetails, id = newLogId()): Promise<string> {
  await writeNewLog(id, { source: 'custom', barcode: '', name: name.trim().slice(0, 200), foodKind: 'food', traits: [], ...detailFields(details, false) });
  return id;
}

/** A home-cooked meal: its ingredients and their amounts, as one log. */
export async function addMealLog(meal: { name: string; items: MealItem[] }, details: LogDetails, id = newLogId()): Promise<string> {
  await writeNewLog(id, {
    source: 'meal',
    barcode: '',
    name: meal.name.trim().slice(0, 200),
    foodKind: 'food',
    traits: [],
    items: itemFields(meal.items),
    ...detailFields(details, false),
  });
  return id;
}

/** Saves (or replaces, by id) a meal for reuse, on the user's account. */
export async function saveMeal(meal: SavedMeal) {
  if (state.status !== 'ready') throw new Error('Sign in to save meals.');
  const others = state.meals.filter((m) => m.id !== meal.id);
  if (others.length >= MAX_SAVED_MEALS) throw new Error(`You can save up to ${MAX_SAVED_MEALS} meals. Delete one first.`);
  const meals = [{ id: meal.id, name: meal.name.trim().slice(0, 100), items: itemFields(meal.items) }, ...others.map((m) => ({ id: m.id, name: m.name, items: itemFields(m.items) }))];
  await setDoc(doc(db(), 'users', state.uid), { meals, updatedAt: serverTimestamp() }, { merge: true });
}

export async function deleteMeal(id: string) {
  if (state.status !== 'ready') throw new Error('Sign in first.');
  const meals = state.meals.filter((m) => m.id !== id).map((m) => ({ id: m.id, name: m.name, items: itemFields(m.items) }));
  await setDoc(doc(db(), 'users', state.uid), { meals, updatedAt: serverTimestamp() }, { merge: true });
}

const DETAIL_KEYS = ['eatenAt', 'servings', 'amount', 'unit', 'estimated', 'note'];

export async function updateLog(id: string, details: LogDetails, items?: MealItem[]) {
  // Not saved yet: change the kept copy and save it whole (same id, so still no duplicate).
  const pending = outboxEntry(id);
  if (pending) {
    const base = Object.fromEntries(Object.entries(pending.data).filter(([k]) => !DETAIL_KEYS.includes(k)));
    return writeNewLog(id, { ...base, ...detailFields(details, false), ...(items ? { items: itemFields(items) } : {}) });
  }
  const fields = detailFields(details, true);
  if (items) fields.items = itemFields(items);
  try {
    await confirmed(updateDoc(doc(db(), 'users', requireUid(), 'foodLogs', id), fields));
  } catch (e) {
    throw new SaveError(await failReason(e));
  }
}

export async function deleteLog(id: string) {
  // Not saved yet: drop the kept copy; also delete on Firebase in case a queued write gets through.
  if (outboxEntry(id)) {
    await removeOutbox(id);
    void deleteDoc(doc(db(), 'users', requireUid(), 'foodLogs', id)).catch(() => undefined);
    deleteKeptPhoto(id);
    return;
  }
  try {
    await confirmed(deleteDoc(doc(db(), 'users', requireUid(), 'foodLogs', id)));
  } catch (e) {
    throw new SaveError(await failReason(e));
  }
  deleteKeptPhoto(id);
}

/** Deletes every food log of this account (in batches of 400). */
export async function deleteAllLogs() {
  const uid = requireUid();
  const col = collection(db(), 'users', uid, 'foodLogs');
  await removeOutbox(outboxEntries(uid).map((e) => e.id));
  for (;;) {
    const snap = await getDocs(query(col, limit(400)));
    if (snap.empty) return deleteAllKeptPhotos();
    const batch = writeBatch(db());
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

export async function saveHabits(habits: HabitSettings) {
  await setDoc(doc(db(), 'users', requireUid()), { habits, updatedAt: serverTimestamp() }, { merge: true });
}
