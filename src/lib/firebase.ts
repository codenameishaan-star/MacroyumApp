import { type FirebaseApp, type FirebaseOptions, getApp, getApps, initializeApp } from 'firebase/app';
import { type Auth, getAuth, initializeAuth } from 'firebase/auth';

import { getAuthPersistence } from '@/lib/auth-persistence';

/**
 * Firebase setup for Macroyum: Authentication, plus Firestore for one small
 * per-user document holding the user's own avoid list (see avoid-list.ts).
 * No Analytics, no service-account keys.
 *
 * Values come from Expo environment variables in `.env.local` (see
 * `.env.example`). Each variable must be written out in full as
 * `process.env.EXPO_PUBLIC_…` so Expo can insert it when the app is bundled.
 */
const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

const ENV_NAMES: Record<keyof typeof config, string> = {
  apiKey: 'EXPO_PUBLIC_FIREBASE_API_KEY',
  authDomain: 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  projectId: 'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  storageBucket: 'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'EXPO_PUBLIC_FIREBASE_APP_ID',
};

/** Names of any environment variables that are missing or empty. */
export const missingFirebaseEnv: string[] = (Object.keys(config) as (keyof typeof config)[])
  .filter((key) => !config[key]?.trim())
  .map((key) => ENV_NAMES[key]);

export const isFirebaseConfigured = missingFirebaseEnv.length === 0;

let auth: Auth | null = null;

/** The Firebase app, or null when the environment variables aren't filled in. */
export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null;
  if (getApps().length) return getApp();
  const options: FirebaseOptions = Object.fromEntries(Object.entries(config).map(([key, value]) => [key, value!.trim()]));
  return initializeApp(options);
}

/**
 * Returns the Firebase Auth instance, creating it on first use.
 * Returns null when the environment variables aren't filled in, so the rest of
 * the app (scanner, saved scans) keeps working without an account.
 */
export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseApp();
  if (!app) return null;
  if (auth) return auth;
  try {
    auth = initializeAuth(app, { persistence: getAuthPersistence() });
  } catch {
    // Already initialized (for example after a fast refresh during development).
    auth = getAuth(app);
  }
  return auth;
}
