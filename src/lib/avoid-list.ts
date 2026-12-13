import { doc, getDoc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import { useEffect } from 'react';

import { getDiet, setDiet } from '@/lib/app-prefs';
import { useAuth } from '@/lib/auth';
import { getFirebaseApp } from '@/lib/firebase';

/**
 * The user's avoid list (allergens + other foods), saved to their own account.
 *
 * Firestore document `users/{uid}`, field `avoid: { allergens, custom }`.
 * Only that signed-in user can read or write it, given the security rules in
 * `firestore.rules` in the project root (Firestore must be enabled in the Firebase console).
 *
 * The phone keeps a working copy in app-prefs, which all filtering reads:
 * - signing in loads the account's list (if it has one) over the phone's copy;
 * - signing out clears a list that came from an account, so the next person
 *   using this phone doesn't inherit it.
 * Nothing else (scan history, taste notes, goals) is uploaded.
 */

export type AvoidList = { allergens: string[]; custom: string[] };

// The account whose list is currently loaded on this phone.
let loadedFor: string | null = null;

function userDoc(uid: string) {
  const app = getFirebaseApp();
  if (!app) throw new Error('Firebase isn’t set up in this build.');
  return doc(getFirestore(app), 'users', uid);
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, 100) : [];
}

export async function loadAvoidList(uid: string): Promise<AvoidList | null> {
  const snap = await getDoc(userDoc(uid));
  const avoid = snap.exists() ? snap.data()?.avoid : undefined;
  return avoid ? { allergens: strings(avoid.allergens), custom: strings(avoid.custom) } : null;
}

/**
 * Applies the list on this phone right away, then saves it to the account when
 * signed in. Returns where it was saved; throws only if the account save fails
 * (the phone copy is kept either way).
 */
export async function saveAvoidList(list: AvoidList, uid: string | null): Promise<'account' | 'phone'> {
  await setDiet({ ...getDiet(), allergens: list.allergens, customAvoid: list.custom });
  if (!uid) return 'phone';
  await setDoc(userDoc(uid), { avoid: list, updatedAt: serverTimestamp() }, { merge: true });
  loadedFor = uid;
  return 'account';
}

/** Keeps the phone's copy in step with the signed-in account. Mount once (root layout). */
export function useAvoidListSync() {
  const auth = useAuth();
  const uid = auth.status === 'signed_in' ? auth.user.uid : null;

  useEffect(() => {
    if (auth.status === 'loading' || auth.status === 'not_configured') return;
    if (!uid) {
      if (loadedFor) {
        loadedFor = null;
        void setDiet({ ...getDiet(), allergens: [], customAvoid: [] });
      }
      return;
    }
    if (loadedFor === uid) return;
    let cancelled = false;
    loadAvoidList(uid)
      .then((list) => {
        if (cancelled) return;
        loadedFor = uid;
        // No saved list yet: keep what's on the phone (not uploaded until the user saves).
        if (list) void setDiet({ ...getDiet(), allergens: list.allergens, customAvoid: list.custom });
      })
      .catch(() => {
        // Offline or Firestore not set up: keep the phone's copy; retried on next launch.
      });
    return () => {
      cancelled = true;
    };
  }, [auth.status, uid]);
}
