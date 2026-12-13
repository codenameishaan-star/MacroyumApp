import { File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { findLicensedImage, type ImageLookup, type LicensedImage } from '@/lib/licensed-images';
import type { OffProduct } from '@/lib/open-food-facts';

/**
 * Which openly licensed "similar food" photo each product uses, saved on this phone
 * (`licensed-food-images.json`) so the same product shows the same photo everywhere and
 * Wikimedia Commons is asked once per product, not on every screen.
 * The photo files themselves are cached by expo-image (memory + disk).
 */

type Entry = { image: LicensedImage; at: number } | { none: true; at: number };

const FILE_NAME = 'licensed-food-images.json';
const TEMP_NAME = 'licensed-food-images.tmp.json';
const CAN_PERSIST = Platform.OS !== 'web';
// A "no suitable photo" answer is asked again after two weeks; found photos are kept.
const NONE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;
// Be gentle with Commons: at most two searches at a time.
const MAX_CONCURRENT = 2;
const MAX_ENTRIES = 2000;

const entries = new Map<string, Entry>();
const inFlight = new Map<string, Promise<Entry | null>>();
let loadPromise: Promise<void> | null = null;
let writeChain = Promise.resolve();
let running = 0;
const queue: (() => void)[] = [];

function load(): Promise<void> {
  if (!loadPromise) {
    loadPromise = (async () => {
      if (!CAN_PERSIST) return;
      try {
        const file = new File(Paths.document, FILE_NAME);
        if (!file.exists) return;
        const saved = JSON.parse(await file.text());
        for (const [key, value] of Object.entries(saved ?? {})) {
          const e = value as Entry;
          if (e && typeof e.at === 'number' && ('none' in e || (e.image && /^https:\/\//.test(e.image.url)))) entries.set(key, e);
        }
      } catch {
        // A damaged cache file only means photos are looked up again.
      }
    })();
  }
  return loadPromise;
}

function persist() {
  if (!CAN_PERSIST) return;
  // Keep the newest entries if the cache grows large.
  const list = [...entries].sort((a, b) => b[1].at - a[1].at).slice(0, MAX_ENTRIES);
  const json = JSON.stringify(Object.fromEntries(list));
  writeChain = writeChain
    .then(async () => {
      const temp = new File(Paths.document, TEMP_NAME);
      temp.create({ overwrite: true });
      await temp.write(json);
      await temp.move(new File(Paths.document, FILE_NAME), { overwrite: true });
    })
    .catch(() => {});
}

async function withSlot<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((resolve) => queue.push(resolve));
  running++;
  try {
    return await task();
  } finally {
    running--;
    queue.shift()?.();
  }
}

function fresh(e: Entry | undefined): e is Entry {
  return !!e && ('image' in e || Date.now() - e.at < NONE_TTL_MS);
}

/** Looks up (once) the photo for a product. Network errors return null and aren't saved, so they're retried later. */
function resolve(lookup: ImageLookup, canSearch: boolean): Promise<Entry | null> {
  const known = entries.get(lookup.key);
  if (fresh(known)) return Promise.resolve(known);
  if (!canSearch) return Promise.resolve(null);
  const pending = inFlight.get(lookup.key);
  if (pending) return pending;

  const promise = withSlot(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const image = await findLicensedImage(lookup, controller.signal);
      const entry: Entry = image ? { image, at: Date.now() } : { none: true, at: Date.now() };
      entries.set(lookup.key, entry);
      persist();
      return entry;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }).finally(() => inFlight.delete(lookup.key));
  inFlight.set(lookup.key, promise);
  return promise;
}

/** A Commons photo that failed to load: use the illustration for this product from now on (until the entry expires). */
export function markLicensedImageFailed(key: string) {
  entries.set(key, { none: true, at: Date.now() });
  persist();
}

export type LicensedImageState = { status: 'loading' } | { status: 'found'; image: LicensedImage } | { status: 'none' };

/**
 * The similar-food photo for a product. With `enabled` false (the product has its own photo) nothing is fetched.
 * A lookup without categories (e.g. a saved scan) only reads the cache, filled when the product's details were
 * shown, so it can't pick a different photo from a name alone.
 */
export function useLicensedImage(lookup: ImageLookup | undefined, enabled: boolean): LicensedImageState {
  const key = enabled && lookup ? lookup.key : '';
  const canSearch = !!lookup && (lookup.categories !== undefined || !lookup.key.startsWith('code:'));
  const [state, setState] = useState<LicensedImageState>(() => {
    const e = key ? entries.get(key) : undefined;
    return fresh(e) ? toState(e) : { status: key ? 'loading' : 'none' };
  });

  useEffect(() => {
    if (!key || !lookup) {
      setState({ status: 'none' });
      return;
    }
    let active = true;
    const e = entries.get(key);
    if (fresh(e)) {
      setState(toState(e));
      return;
    }
    setState({ status: 'loading' });
    load()
      .then(() => resolve(lookup, canSearch))
      .then((entry) => active && setState(entry ? toState(entry) : { status: 'none' }))
      .catch(() => active && setState({ status: 'none' }));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key identifies the lookup
  }, [key, canSearch]);

  return state;
}

function toState(e: Entry): LicensedImageState {
  return 'image' in e ? { status: 'found', image: e.image } : { status: 'none' };
}

/** The image lookup for an Open Food Facts product, keyed by barcode so every screen agrees. */
export function imageLookupFor(product: OffProduct): ImageLookup | undefined {
  const name = (product.product_name || product.product_name_en || '').trim();
  const key = product.code ? `code:${product.code}` : name ? `name:${name.toLowerCase()}` : '';
  if (!key) return undefined;
  return { key, name, brand: product.brands, categories: product.categories_tags ?? [] };
}

/** Lookup for something saved earlier (scan, food log): reads the cache only, unless its category is known. */
export function savedImageLookup(barcode: string, name?: string, brand?: string, category?: string): ImageLookup {
  return { key: `code:${barcode}`, name, brand, categories: category ? [category] : undefined };
}
