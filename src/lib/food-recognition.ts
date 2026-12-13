import { File } from 'expo-file-system';
import { getFunctions, httpsCallable } from 'firebase/functions';

import { getFirebaseApp } from '@/lib/firebase';

/**
 * Suggests a food name from a photo, through YOUR OWN Firebase Cloud Function
 * named `recognizeFood`. The app holds no AI key: the function (on your server)
 * checks the user is signed in, keeps the provider key as a server secret, asks
 * the vision provider, and returns only generic food names with a confidence.
 *
 * SETUP REQUIRED: no provider or function is set up yet, so
 * PHOTO_RECOGNITION_CONFIGURED is false and nothing is ever sent. After the
 * function is deployed (see the setup steps given with this feature), set it to
 * true. Photos are sent only when the user taps "Identify this food".
 *
 * Results are suggestions: the user confirms or corrects the name (and any estimated portion,
 * shown as an estimate and editable before saving), then picks
 * the exact product from the food database. Nothing about brands or nutrition
 * comes from the photo.
 */
export const PHOTO_RECOGNITION_CONFIGURED = false;
/** Region the `recognizeFood` function is deployed to. */
const FUNCTIONS_REGION = 'us-central1';
const TIMEOUT_MS = 20_000;
/** Below this, the app says it couldn't identify the food instead of guessing. */
export const MIN_CONFIDENCE = 0.5;
const MAX_SUGGESTIONS = 4;

/** `grams`: the portion the service estimated from the photo, only when it gave a sensible number. Always shown as an estimate for the user to check. */
export type FoodSuggestion = { name: string; confidence: number; grams?: number };
const MAX_ESTIMATED_GRAMS = 2000;
export type RecognitionResult =
  | { status: 'not_configured' }
  /** Most likely first; several when the photo may show several foods. */
  | { status: 'suggestions'; items: FoodSuggestion[] }
  | { status: 'uncertain' }
  | { status: 'failed'; message: string };

/** Turns the function's reply into suggestions, dropping anything unclear. Exported for tests. */
export function toResult(data: unknown): RecognitionResult {
  const foods: unknown[] = Array.isArray((data as any)?.foods) ? (data as any).foods : [];
  const items = foods
    .map((f: any) => ({
      name: typeof f?.name === 'string' ? f.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '',
      confidence: typeof f?.confidence === 'number' ? f.confidence : 0,
      grams: typeof f?.grams === 'number' && f.grams > 0 && f.grams <= MAX_ESTIMATED_GRAMS ? Math.round(f.grams) : undefined,
    }))
    .filter((f) => f.name && f.confidence >= MIN_CONFIDENCE)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, MAX_SUGGESTIONS);
  return items.length > 0 ? { status: 'suggestions', items } : { status: 'uncertain' };
}

export async function recognizeFood(photoUri: string): Promise<RecognitionResult> {
  const app = getFirebaseApp();
  if (!PHOTO_RECOGNITION_CONFIGURED || !app) return { status: 'not_configured' };
  try {
    const image = await new File(photoUri).base64();
    const call = httpsCallable(getFunctions(app, FUNCTIONS_REGION), 'recognizeFood', { timeout: TIMEOUT_MS });
    const { data } = await call({ image, mimeType: 'image/jpeg' });
    return toResult(data);
  } catch (error: any) {
    const code = String(error?.code ?? '');
    const message = code.includes('unauthenticated')
      ? 'Sign in to use photo recognition.'
      : code.includes('deadline-exceeded') || code.includes('unavailable')
        ? 'Recognition took too long or couldn’t be reached. Check your connection.'
        : code.includes('resource-exhausted')
          ? 'Photo recognition has reached its usage limit for now.'
          : code.includes('not-found')
            ? 'The recognition service isn’t deployed yet.'
            : 'Recognition didn’t work this time.';
    return { status: 'failed', message };
  }
}
