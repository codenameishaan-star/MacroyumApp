import { FirebaseError } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { useEffect, useSyncExternalStore } from 'react';

import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase';

/**
 * Account state for the app. Only email/password sign-in is handled here.
 * Nothing in this file reads or uploads scan history or taste preferences —
 * those stay on the phone.
 */

export type AccountUser = { uid: string; email: string | null; emailVerified: boolean };

export type AuthState =
  | { status: 'not_configured' }
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'signed_in'; user: AccountUser };

let state: AuthState = isFirebaseConfigured ? { status: 'loading' } : { status: 'not_configured' };
const listeners = new Set<() => void>();
let started = false;

function setState(next: AuthState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function snapshot(user: User | null): AuthState {
  if (!user) return { status: 'signed_out' };
  return { status: 'signed_in', user: { uid: user.uid, email: user.email, emailVerified: user.emailVerified } };
}

function start() {
  if (started) return;
  started = true;
  const auth = getFirebaseAuth();
  if (!auth) return;
  onAuthStateChanged(auth, (user) => setState(snapshot(user)));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAuth(): AuthState {
  useEffect(start, []);
  return useSyncExternalStore(subscribe, () => state, () => state);
}

function requireAuth() {
  const auth = getFirebaseAuth();
  if (!auth) throw new AuthMessageError('Sign-in isn’t set up in this build yet.');
  return auth;
}

// ---------- Actions ----------

/** Creates the account (which also signs in), then sends the verification email. */
export async function signUp(email: string, password: string): Promise<{ verificationSent: boolean }> {
  const auth = requireAuth();
  const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
  setState(snapshot(user));
  try {
    await sendEmailVerification(user);
    return { verificationSent: true };
  } catch {
    return { verificationSent: false }; // account exists; user can resend from Your account
  }
}

export async function signIn(email: string, password: string) {
  const auth = requireAuth();
  const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
  setState(snapshot(user));
}

export async function sendPasswordReset(email: string) {
  await sendPasswordResetEmail(requireAuth(), email.trim());
}

export async function resendVerification() {
  const user = requireAuth().currentUser;
  if (!user) throw new AuthMessageError('You’re signed out. Sign in to resend the email.');
  await sendEmailVerification(user);
}

/** Re-checks the account with Firebase (for example after tapping the link in the email). */
export async function refreshUser(): Promise<boolean> {
  const user = requireAuth().currentUser;
  if (!user) return false;
  await reload(user);
  setState(snapshot(user));
  return user.emailVerified;
}

export async function signOut() {
  await firebaseSignOut(requireAuth());
  setState({ status: 'signed_out' });
}

// ---------- Validation & messages ----------

export const MIN_PASSWORD_LENGTH = 8;

export function validateEmail(email: string): string | null {
  const value = email.trim();
  if (!value) return 'Enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter a valid email address, like name@example.com.';
  return null;
}

export function validateNewPassword(password: string): string | null {
  if (!password) return 'Create a password.';
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  return null;
}

export function validateConfirm(password: string, confirm: string): string | null {
  if (!confirm) return 'Re-enter your password.';
  if (confirm !== password) return 'Passwords don’t match.';
  return null;
}

class AuthMessageError extends Error {}

/** Turns a Firebase error into a clear, friendly sentence. */
export function authErrorMessage(error: unknown): string {
  if (error instanceof AuthMessageError) return error.message;
  const code = error instanceof FirebaseError ? error.code : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'That email address doesn’t look right.';
    case 'auth/weak-password':
      return 'That password is too weak. Try a longer one.';
    case 'auth/password-does-not-meet-requirements':
      return 'That password doesn’t meet this app’s password rules. Try a longer password with a mix of letters, numbers and symbols.';
    case 'auth/missing-password':
      return 'Enter your password.';
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'That email and password don’t match an account. Check them and try again.';
    case 'auth/user-disabled':
      return 'This account has been turned off. Contact support if you think this is a mistake.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Couldn’t reach the sign-in service. Check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email and password sign-in isn’t turned on for this app’s Firebase project.';
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/configuration-not-found':
    case 'auth/invalid-app-credential':
      return 'The app’s Firebase settings look wrong. Check the values in .env.local and restart the dev server.';
    case 'auth/missing-email':
      return 'Enter your email address.';
    default:
      return code
        ? `Something went wrong (${code}). Please try again.`
        : 'Something went wrong. Please try again.';
  }
}
