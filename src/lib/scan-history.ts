import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { getMacroyumScore, getOfficialNutriScore } from '@/lib/macroyum-score';
import { factsOf, type ProductFacts } from '@/lib/product-changes';
import { foodKind, productPhotoUrl } from '@/lib/product-photo';
import type { OffProduct } from '@/lib/open-food-facts';
import { tasteTraitLabels } from '@/lib/taste-match';

/**
 * Saved scan history, stored on the phone in the app's private documents
 * folder (`scan-history.json`, via expo-file-system) so it survives restarts.
 *
 * - One record per camera scan (the scanner calls `recordScan` once, inside its
 *   scan lock; the same barcode within DUPLICATE_WINDOW_MS is also ignored).
 * - Product details are added only when the lookup actually found them.
 * - Records are kept newest first.
 * - Writes go to a temp file that is then moved over the real one, so an
 *   interrupted save can't leave a half-written history file.
 */

export type ScanStatus = 'looking_up' | 'found' | 'not_found' | 'lookup_failed';

export type ScanRecord = {
  id: string;
  barcode: string;
  /** ISO 8601 date/time of the scan. */
  scannedAt: string;
  status: ScanStatus;
  // Present only when the product record had them:
  name?: string;
  brand?: string;
  imageUrl?: string;
  foodKind?: string; // food category for the placeholder illustration when there's no photo
  nutriScoreGrade?: string; // official Nutri-Score letter, a–e
  macroyumScore?: number; // 0–100
  scoreKind?: 'calculated' | 'estimate' | 'provisional'; // absent on older records (which were calculated)
  tastes?: string[]; // taste words found in the product's categories
  facts?: ProductFacts; // listed nutrients and ingredients at scan time, to spot later changes (absent on older records)
};

type HistoryState = {
  status: 'loading' | 'ready' | 'error';
  records: readonly ScanRecord[];
  /** True if the last save to the phone failed. */
  saveFailed: boolean;
};

const FILE_NAME = 'scan-history.json';
const TEMP_NAME = 'scan-history.tmp.json';
const FILE_VERSION = 1;
const DUPLICATE_WINDOW_MS = 5000;
const STATUSES: ScanStatus[] = ['looking_up', 'found', 'not_found', 'lookup_failed'];

// Web has no app documents folder; history there lasts only for the session.
const CAN_PERSIST = Platform.OS !== 'web';

let state: HistoryState = { status: 'loading', records: [], saveFailed: false };
const listeners = new Set<() => void>();
let loadPromise: Promise<void> | null = null;
let writeChain: Promise<void> = Promise.resolve();
// Never save until the saved file has been read successfully, so a read error
// can't overwrite history that's still on the phone.
let loadedOk = false;

function setState(next: Partial<HistoryState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ---------- Loading ----------

function historyFile() {
  return new File(Paths.document, FILE_NAME);
}

/** Loads saved history once. Safe to call many times. */
export function ensureHistoryLoaded(): Promise<void> {
  if (!loadPromise) {
    loadPromise = loadFromDisk().catch(() => {
      loadPromise = null; // allow "Try again"
      setState({ status: 'error' });
    });
  }
  return loadPromise;
}

/** Retry after a load error. */
export function reloadHistory() {
  setState({ status: 'loading' });
  void ensureHistoryLoaded();
}

async function loadFromDisk() {
  let saved: ScanRecord[] = [];
  if (CAN_PERSIST) {
    const file = historyFile();
    if (file.exists) {
      const text = await file.text();
      saved = parseHistory(text);
    }
  }
  // Keep any scans recorded while loading, then sort newest first.
  const recordedMeanwhile = state.records.length > 0;
  const merged = new Map<string, ScanRecord>();
  for (const r of [...state.records, ...saved]) if (!merged.has(r.id)) merged.set(r.id, r);
  loadedOk = true;
  setState({ status: 'ready', records: sortNewestFirst([...merged.values()]) });
  if (recordedMeanwhile) persist();
}

function parseHistory(text: string): ScanRecord[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return []; // unreadable file: start fresh (it will be replaced on the next save)
  }
  const list = Array.isArray(data) ? data : Array.isArray((data as any)?.records) ? (data as any).records : [];
  return list
    .filter(isValidRecord)
    .map((r: ScanRecord) =>
      // A lookup can't still be running after a restart.
      r.status === 'looking_up' ? { ...r, status: 'lookup_failed' as const } : r
    );
}

function isValidRecord(value: any): value is ScanRecord {
  return (
    value &&
    typeof value.id === 'string' &&
    typeof value.barcode === 'string' &&
    typeof value.scannedAt === 'string' &&
    !Number.isNaN(Date.parse(value.scannedAt)) &&
    STATUSES.includes(value.status)
  );
}

function sortNewestFirst(records: ScanRecord[]): ScanRecord[] {
  return records.sort((a, b) => Date.parse(b.scannedAt) - Date.parse(a.scannedAt));
}

// ---------- Saving ----------

function persist() {
  if (!CAN_PERSIST || !loadedOk) return;
  const json = JSON.stringify({ version: FILE_VERSION, records: state.records });
  writeChain = writeChain
    .then(async () => {
      const temp = new File(Paths.document, TEMP_NAME);
      temp.create({ overwrite: true });
      await temp.write(json);
      await temp.move(historyFile(), { overwrite: true });
      if (state.saveFailed) setState({ saveFailed: false });
    })
    .catch(() => {
      setState({ saveFailed: true });
    });
}

// ---------- Updating ----------

/**
 * Records one camera scan and returns its id. Call once per scan.
 * A repeat read of the same barcode within a few seconds returns the existing record.
 */
export function recordScan(barcode: string): string {
  const now = Date.now();
  const latest = state.records[0];
  if (latest && latest.barcode === barcode && now - Date.parse(latest.scannedAt) < DUPLICATE_WINDOW_MS) {
    return latest.id;
  }
  const record: ScanRecord = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    barcode,
    scannedAt: new Date(now).toISOString(),
    status: 'looking_up',
  };
  setState({ records: [record, ...state.records] });
  // Saved after loading finishes (persist() is a no-op until then).
  void ensureHistoryLoaded().then(persist);
  return record.id;
}

function updateRecord(id: string, update: (record: ScanRecord) => ScanRecord) {
  let changed = false;
  const records = state.records.map((r) => {
    if (r.id !== id) return r;
    changed = true;
    return update(r);
  });
  if (!changed) return;
  setState({ records });
  void ensureHistoryLoaded().then(persist);
}

/** Removes one saved scan from this phone. */
export function deleteScan(id: string) {
  if (!state.records.some((r) => r.id === id)) return;
  setState({ records: state.records.filter((r) => r.id !== id) });
  void ensureHistoryLoaded().then(persist);
}

/** The lookup found the product: store only the details that are actually present. */
export function markScanFound(id: string, product: OffProduct) {
  updateRecord(id, (r) => ({
    id: r.id,
    barcode: r.barcode,
    scannedAt: r.scannedAt,
    status: 'found',
    ...detailsFromProduct(product),
  }));
}

export function markScanNotFound(id: string) {
  updateRecord(id, (r) => ({ id: r.id, barcode: r.barcode, scannedAt: r.scannedAt, status: 'not_found' }));
}

/** The lookup failed or was interrupted; keeps any details already found. */
export function markScanLookupFailed(id: string) {
  updateRecord(id, (r) => (r.status === 'looking_up' ? { ...r, status: 'lookup_failed' } : r));
}

function detailsFromProduct(product: OffProduct): Partial<ScanRecord> {
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
  const details: Partial<ScanRecord> = {};

  const name = text(product.product_name) ?? text(product.product_name_en);
  if (name) details.name = name;
  const brand = text(product.brands);
  if (brand) details.brand = brand;
  const imageUrl = productPhotoUrl(product, 'small');
  if (imageUrl) details.imageUrl = imageUrl;
  details.foodKind = foodKind(product);

  const official = getOfficialNutriScore(product);
  if (official.kind === 'grade') details.nutriScoreGrade = official.grade;
  const score = getMacroyumScore(product);
  details.macroyumScore = score.score;
  details.scoreKind = score.kind;

  const tastes = tasteTraitLabels(product);
  if (tastes.length) details.tastes = tastes;
  details.facts = factsOf(product);

  return details;
}

// ---------- React ----------

export function useScanHistory(): HistoryState {
  useEffect(() => {
    void ensureHistoryLoaded();
  }, []);
  return useSyncExternalStore(subscribe, () => state, () => state);
}
