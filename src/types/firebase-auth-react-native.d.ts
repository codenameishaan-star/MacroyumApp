import type { Persistence, ReactNativeAsyncStorage } from 'firebase/auth';

/**
 * `getReactNativePersistence` is exported by Firebase Auth's React Native build
 * (which Metro uses in the app), but Firebase's published TypeScript types only
 * describe the web build. This tells TypeScript about it.
 */
declare module 'firebase/auth' {
  export function getReactNativePersistence(storage: ReactNativeAsyncStorage): Persistence;
}
