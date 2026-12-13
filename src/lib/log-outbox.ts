import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

/**
 * New food logs the server hasn't confirmed yet, kept on this phone (`food-log-outbox.json`) so they
 * survive closing the app and can be retried. An entry leaves the outbox only once Firebase confirms it
 * (or the user deletes it). Each entry keeps its log id, so retrying rewrites the same document and can't
 * create a duplicate. Entries are tied to the account that made them and shown only to that account.
 */

/** Why an entry isn't saved: no connection, Firestore not set up for the project, refused by rules, or not confirmed for another reason. */
export type FailReason = 'offline' | 'not_set_up' | 'rules' | 'unconfirmed' | 'other';
export type OutboxEntry = {
  id: string;
  uid: string;
  /** The log fields, exactly as they'll be written (no server timestamps). */
  data: Record<string, unknown>;
  status: 'saving' | 'failed';
  reason?: FailReason;
  at: string;
};

const FILE_NAME = 'food-log-outbox.json';
const CAN_PERSIST = Platform.OS !== 'web';
const MAX_ENTRIES = 200;

let entries = new Map<string, OutboxEntry>();
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function emit() {
  listeners.forEach((l) => l());
}

export function subscribeOutbox(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Loads saved entries once. Anything that was mid-save when the app closed is shown as not saved. */
export function loadOutbox(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      if (!CAN_PERSIST) return;
      try {
        const file = new File(Paths.document, FILE_NAME);
        if (!file.exists) return;
        const raw = JSON.parse(await file.text());
        for (const e of Array.isArray(raw) ? raw : []) {
          if (typeof e?.id !== 'string' || typeof e?.uid !== 'string' || !e.data || typeof e.data !== 'object') continue;
          if (!entries.has(e.id)) entries.set(e.id, { id: e.id, uid: e.uid, data: e.data, status: 'failed', reason: e.reason ?? 'unconfirmed', at: String(e.at ?? '') });
        }
        emit();
      } catch {
        // Unreadable file: nothing to restore.
      }
    })();
  }
  return loading;
}

function persist() {
  if (!CAN_PERSIST) return Promise.resolve();
  const snapshot = JSON.stringify([...entries.values()].slice(-MAX_ENTRIES));
  // One write at a time, via a temp file moved into place, so a crash can't leave a half-written file.
  writeChain = writeChain
    .then(async () => {
      const temp = new File(Paths.document, `${FILE_NAME}.tmp`);
      temp.create({ overwrite: true });
      await temp.write(snapshot);
      await temp.move(new File(Paths.document, FILE_NAME), { overwrite: true });
    })
    .catch(() => undefined);
  return writeChain;
}

export function outboxEntries(uid: string): OutboxEntry[] {
  return [...entries.values()].filter((e) => e.uid === uid);
}

export function outboxEntry(id: string): OutboxEntry | undefined {
  return entries.get(id);
}

export async function putOutbox(entry: OutboxEntry) {
  await loadOutbox();
  entries.set(entry.id, entry);
  emit();
  await persist();
}

export async function markOutbox(id: string, patch: Partial<Pick<OutboxEntry, 'status' | 'reason'>>) {
  const e = entries.get(id);
  if (!e) return;
  entries.set(id, { ...e, ...patch });
  emit();
  await persist();
}

export async function removeOutbox(ids: string | string[]) {
  let changed = false;
  for (const id of Array.isArray(ids) ? ids : [ids]) changed = entries.delete(id) || changed;
  if (!changed) return;
  emit();
  await persist();
}
