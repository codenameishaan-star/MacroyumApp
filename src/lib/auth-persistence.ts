import { File, Paths } from 'expo-file-system';
import { getReactNativePersistence, type Persistence, type ReactNativeAsyncStorage } from 'firebase/auth';

/**
 * Keeps the Firebase sign-in session on the phone so you stay signed in after
 * closing the app. Firebase's own React Native persistence is used; it just
 * needs a small key/value store, which we back with one JSON file in the app's
 * private documents folder (expo-file-system, already part of Expo).
 *
 * Only Firebase's own session data goes in this file. Scan history and taste
 * preferences are stored separately and are never sent to Firebase.
 */

const FILE_NAME = 'firebase-auth-session.json';
const TEMP_NAME = 'firebase-auth-session.tmp.json';

let cache: Record<string, string> | null = null;
let chain: Promise<unknown> = Promise.resolve();

/** Runs storage operations one at a time so writes never interleave. */
function queue<T>(task: () => Promise<T>): Promise<T> {
  const next = chain.then(task, task);
  chain = next.catch(() => undefined);
  return next;
}

async function load(): Promise<Record<string, string>> {
  if (cache) return cache;
  const file = new File(Paths.document, FILE_NAME);
  let data: Record<string, string> = {};
  if (file.exists) {
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) if (typeof value === 'string') data[key] = value;
      }
    } catch {
      data = {}; // unreadable file: treat as signed out
    }
  }
  cache = data;
  return data;
}

async function save(data: Record<string, string>) {
  const temp = new File(Paths.document, TEMP_NAME);
  temp.create({ overwrite: true });
  await temp.write(JSON.stringify(data));
  await temp.move(new File(Paths.document, FILE_NAME), { overwrite: true });
}

export const fileStorage: ReactNativeAsyncStorage = {
  getItem: (key) => queue(async () => (await load())[key] ?? null),
  setItem: (key, value) =>
    queue(async () => {
      const data = { ...(await load()), [key]: value };
      await save(data);
      cache = data;
    }),
  removeItem: (key) =>
    queue(async () => {
      const current = await load();
      if (!(key in current)) return;
      const data = { ...current };
      delete data[key];
      await save(data);
      cache = data;
    }),
};

export function getAuthPersistence(): Persistence {
  return getReactNativePersistence(fileStorage);
}
