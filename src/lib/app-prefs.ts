import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * Small app settings kept on this phone (`app-prefs.json`): whether the
 * welcome screen has been seen, the user's own dietary preferences, the optional
 * age group used for Daily Health comparisons, and summary notification switches.
 * Never sent anywhere (not to Firebase, not to Open Food Facts).
 */

export type Diet = {
  vegetarian: boolean;
  vegan: boolean;
  /** Open Food Facts allergen tags, e.g. 'en:milk'. */
  allergens: string[];
  /** Other foods to avoid, as the user named them (e.g. "Pork", "cilantro"). */
  customAvoid: string[];
  /** Nutrient goals, e.g. 'salt' (less) or 'proteins' (more). */
  goals: string[];
};

export const NO_DIET: Diet = { vegetarian: false, vegan: false, allergens: [], customAvoid: [], goals: [] };

/** 'adult' = 19 or older. Only used to choose whether adult references are compared; never sent anywhere. */
export type AgeGroup = 'adult' | 'under19';
export type SummaryNotify = { week: boolean; month: boolean; year: boolean };
export const NO_SUMMARY_NOTIFY: SummaryNotify = { week: false, month: false, year: false };

type Prefs = { welcomeSeen: boolean; diet: Diet; ageGroup?: AgeGroup; summaryNotify: SummaryNotify };
type PrefsState = { status: 'loading' | 'ready'; prefs: Prefs };

const FILE_NAME = 'app-prefs.json';
const CAN_PERSIST = Platform.OS !== 'web';

let state: PrefsState = { status: 'loading', prefs: { welcomeSeen: false, diet: NO_DIET, summaryNotify: NO_SUMMARY_NOTIFY } };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

function setState(next: PrefsState) {
  state = next;
  listeners.forEach((l) => l());
}

function ensureLoaded() {
  if (!loading) {
    loading = (async () => {
      let prefs: Prefs = { welcomeSeen: false, diet: NO_DIET, summaryNotify: NO_SUMMARY_NOTIFY };
      if (CAN_PERSIST) {
        try {
          const file = new File(Paths.document, FILE_NAME);
          if (file.exists) {
            const data = JSON.parse(await file.text());
            prefs = {
              welcomeSeen: data?.welcomeSeen === true,
              diet: parseDiet(data?.diet),
              ageGroup: data?.ageGroup === 'adult' || data?.ageGroup === 'under19' ? data.ageGroup : undefined,
              summaryNotify: { week: data?.summaryNotify?.week === true, month: data?.summaryNotify?.month === true, year: data?.summaryNotify?.year === true },
            };
          }
        } catch {
          // Unreadable: fall back to defaults.
        }
      }
      // Keep changes made while loading.
      setState({
        status: 'ready',
        prefs: {
          welcomeSeen: prefs.welcomeSeen || state.prefs.welcomeSeen,
          diet: dietChanged ? state.prefs.diet : prefs.diet,
          ageGroup: otherChanged ? state.prefs.ageGroup : prefs.ageGroup,
          summaryNotify: otherChanged ? state.prefs.summaryNotify : prefs.summaryNotify,
        },
      });
    })();
  }
  return loading;
}

let dietChanged = false;
let otherChanged = false;

function parseDiet(raw: any): Diet {
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  return {
    vegetarian: raw?.vegetarian === true,
    vegan: raw?.vegan === true,
    allergens: strings(raw?.allergens),
    customAvoid: strings(raw?.customAvoid),
    goals: strings(raw?.goals),
  };
}

let writeChain: Promise<void> = Promise.resolve();

async function save() {
  await ensureLoaded();
  if (!CAN_PERSIST) return;
  // One save at a time (writes are async), via a temp file moved into place,
  // so overlapping saves or a crash mid-write can't leave an empty file.
  writeChain = writeChain
    .then(async () => {
      const temp = new File(Paths.document, `${FILE_NAME}.tmp`);
      temp.create({ overwrite: true });
      await temp.write(JSON.stringify(state.prefs));
      await temp.move(new File(Paths.document, FILE_NAME), { overwrite: true });
    })
    .catch(() => {
      // Not critical: the next change saves again.
    });
  await writeChain;
}

export async function markWelcomeSeen() {
  if (state.prefs.welcomeSeen && state.status === 'ready') return;
  setState({ ...state, prefs: { ...state.prefs, welcomeSeen: true } });
  await save();
}

/** Current settings, for code outside React. */
export function getDiet(): Diet {
  return state.prefs.diet;
}

export async function setDiet(diet: Diet) {
  dietChanged = true;
  setState({ ...state, prefs: { ...state.prefs, diet } });
  await save();
}

export async function setAgeGroup(ageGroup: AgeGroup | undefined) {
  otherChanged = true;
  setState({ ...state, prefs: { ...state.prefs, ageGroup } });
  await save();
}

export async function setSummaryNotify(summaryNotify: SummaryNotify) {
  otherChanged = true;
  setState({ ...state, prefs: { ...state.prefs, summaryNotify } });
  await save();
}

/** Loaded settings, for code outside React (e.g. scheduling at app start). */
export async function loadPrefs(): Promise<Prefs> {
  await ensureLoaded();
  return state.prefs;
}

export function useAppPrefs(): PrefsState {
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
}
