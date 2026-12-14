import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * A small value kept in a JSON file in the app's private documents folder (same approach as scan-history.ts):
 * - loaded once; nothing is saved until the file has been read, so a read error can't overwrite saved data;
 * - each save goes to a temp file that is then moved over the real one, so an interrupted save can't leave half a file;
 * - on web there's no documents folder, so the value lasts only for the session.
 */
export type LocalState<T> = { status: 'loading' | 'ready' | 'error'; value: T; saveFailed: boolean };

export type LocalStore<T> = {
  get(): LocalState<T>;
  /** Applies a change. Runs after loading, so it never works on a value that hasn't been read yet. */
  update(change: (value: T) => T): Promise<void>;
  ensureLoaded(): Promise<void>;
  use(): LocalState<T>;
};

const CAN_PERSIST = Platform.OS !== 'web';

export function createLocalStore<T>(name: string, empty: T, parse: (data: unknown) => T): LocalStore<T> {
  let state: LocalState<T> = { status: 'loading', value: empty, saveFailed: false };
  const listeners = new Set<() => void>();
  let loadPromise: Promise<void> | null = null;
  let writeChain: Promise<void> = Promise.resolve();
  let loadedOk = false;
  const file = () => new File(Paths.document, `${name}.json`);

  const set = (next: Partial<LocalState<T>>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  async function load() {
    let value = empty;
    if (CAN_PERSIST && file().exists) {
      try {
        value = parse(JSON.parse(await file().text()));
      } catch (e) {
        if (e instanceof SyntaxError) value = empty; // unreadable file: start fresh (replaced on the next save)
        else throw e;
      }
    }
    loadedOk = true;
    set({ status: 'ready', value });
  }

  function ensureLoaded() {
    if (!loadPromise) {
      loadPromise = load().catch(() => {
        loadPromise = null; // allow a retry
        set({ status: 'error' });
      });
    }
    return loadPromise;
  }

  function persist() {
    if (!CAN_PERSIST || !loadedOk) return;
    const json = JSON.stringify(state.value);
    writeChain = writeChain
      .then(async () => {
        const temp = new File(Paths.document, `${name}.tmp.json`);
        temp.create({ overwrite: true });
        await temp.write(json);
        await temp.move(file(), { overwrite: true });
        if (state.saveFailed) set({ saveFailed: false });
      })
      .catch(() => set({ saveFailed: true }));
  }

  return {
    get: () => state,
    ensureLoaded,
    async update(change) {
      await ensureLoaded();
      if (!loadedOk) return; // the file couldn't be read: don't risk replacing it
      set({ value: change(state.value) });
      persist();
    },
    use() {
      useEffect(() => {
        void ensureLoaded();
      }, []);
      return useSyncExternalStore(
        (l) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
        () => state,
        () => state
      );
    },
  };
}

/** Short random id for a saved item. */
export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
