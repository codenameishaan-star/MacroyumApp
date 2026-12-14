import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Open Food Facts client.
 * Docs: https://openfoodfacts.github.io/openfoodfacts-server/api/
 *
 * - Reads need no account, but OFF asks every app to send a custom User-Agent
 *   in the form `AppName/Version (contact)`.
 * - OFF asks apps to use the staging server while testing. Development builds
 *   (including Expo Go) use staging; release builds use production.
 * - Rate limits: 15 product reads/min and 10 searches/min per IP. Product
 *   lookups are cached for the session and searches are cached and throttled
 *   (see `searchByCategory`).
 * - Always request only the `fields` we need.
 */

// TODO: put a contact address or project URL here before releasing, as OFF requests.
const CONTACT = 'contact not set';

const USE_STAGING = __DEV__;

const BASE_URL = USE_STAGING
  ? 'https://world.openfoodfacts.net'
  : 'https://world.openfoodfacts.org';

// Staging is protected by a public shared login (off:off) to keep it out of search engines.
const STAGING_AUTH = 'Basic b2ZmOm9mZg==';

const REQUEST_TIMEOUT_MS = 15000;

/**
 * Nutri-Score fields. OFF returns the rating in two places, and either can be
 * missing: top-level (`nutriscore_grade`, `nutriscore_score`, `nutriscore_version`,
 * legacy `nutrition_grades`) and per algorithm version (`nutriscore.2023.*`;
 * dotted field selection keeps responses small).
 */
const NUTRISCORE_FIELDS = [
  'nutriscore_grade',
  'nutriscore_score',
  'nutriscore_version',
  'nutrition_grades',
  'nutriscore.2023.score',
  'nutriscore.2023.grade',
  'nutriscore.2023.nutriscore_computed',
  'nutriscore.2023.nutriscore_applicable',
  'nutriscore.2023.data.is_beverage',
  'nutriscore.2023.data.is_cheese',
  'nutriscore.2023.data.is_fat_oil_nuts_seeds',
  'nutriscore.2023.data.is_water',
  'nutriscore.2023.data.is_red_meat_product',
  // Per-factor points; the app reads Open Food Facts' fruit/vegetable/legume figure from here.
  'nutriscore.2023.data.components',
  // Inputs for the app's own calculation (see macroyum-score.ts).
  'misc_tags',
  'additives_tags',
];

/**
 * Nutrition facts shown in the app. Units are the normalised units Open Food
 * Facts uses for the `_100g` and `_serving` values.
 */
export const NUTRITION_FACTS: { key: string; label: string; unit: string; indent?: boolean }[] = [
  { key: 'energy-kcal', label: 'Energy', unit: 'kcal' },
  { key: 'energy-kj', label: 'Energy', unit: 'kJ' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'saturated-fat', label: 'Saturated fat', unit: 'g', indent: true },
  { key: 'carbohydrates', label: 'Carbohydrates', unit: 'g' },
  { key: 'sugars', label: 'Sugars', unit: 'g', indent: true },
  { key: 'fiber', label: 'Fiber', unit: 'g' },
  { key: 'proteins', label: 'Protein', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];

/** Allergens and vegan/vegetarian analysis, for the user's dietary preferences. */
const DIET_FIELDS = ['allergens_tags', 'traces_tags', 'ingredients_analysis_tags'];

const PRODUCT_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'image_front_url',
  'image_front_small_url',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'nutrition_data_per',
  'nutriments',
  'categories_tags',
  'categories_hierarchy',
  'compared_to_category',
  'ingredients_tags',
  // Claims printed on the pack (e.g. en:low-fat), for the claim check.
  'labels_tags',
  // Open Food Facts' estimate of each nutrient from the ingredients (CIQUAL), used only when a value isn't listed.
  'nutriments_estimated',
  // Data quality: moderator-checked state, label photos, Open Food Facts' own error flags, last edit.
  'states_tags',
  'data_quality_errors_tags',
  'last_modified_t',
  ...DIET_FIELDS,
  ...NUTRISCORE_FIELDS,
].join(',');

const SEARCH_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'image_front_small_url',
  'categories_tags',
  'categories_hierarchy',
  'ingredients_tags',
  'serving_size',
  ...DIET_FIELDS,
  ...NUTRITION_FACTS.flatMap(({ key }) => [`nutriments.${key}_100g`, `nutriments.${key}_serving`]),
  'nutriments.sodium_100g',
  'nutriments.fruits-vegetables-legumes_100g',
  'nutriments.fruits-vegetables-legumes-estimate-from-ingredients_100g',
  ...['energy-kj', 'sugars', 'saturated-fat', 'fat', 'salt', 'proteins', 'fiber'].map((k) => `nutriments_estimated.${k}_100g`),
  ...NUTRISCORE_FIELDS,
].join(',');

export type OffNutriments = Record<string, number | string | undefined>;

// Numbers are usually JSON numbers, but are typed loosely so a string value
// (e.g. "16") or a missing field can't break parsing. See `macroyum-score.ts`.
type OffNumber = number | string;

/** One Nutri-Score factor, e.g. `{ id: 'salt', points: 8, points_max: 20, unit: 'g', value: 1.71 }`. */
export type OffScoreComponent = { id?: string; points?: OffNumber; points_max?: OffNumber; unit?: string; value?: OffNumber };

export type OffNutriScore2023 = {
  score?: OffNumber;
  grade?: string;
  nutriscore_computed?: OffNumber;
  nutriscore_applicable?: OffNumber;
  data?: {
    is_beverage?: OffNumber;
    is_cheese?: OffNumber;
    is_fat_oil_nuts_seeds?: OffNumber;
    is_water?: OffNumber;
    is_red_meat_product?: OffNumber;
    components?: { negative?: OffScoreComponent[]; positive?: OffScoreComponent[] };
  };
};

export type OffProduct = {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  quantity?: string;
  /** Pack size as a number, in product_quantity_unit (g or ml). */
  product_quantity?: number | string;
  product_quantity_unit?: string;
  image_front_url?: string;
  image_front_small_url?: string;
  serving_size?: string;
  /** Serving size as a number, in serving_quantity_unit (g or ml). */
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutrition_data_per?: string;
  nutriments?: OffNutriments;
  nutriscore_grade?: string;
  nutriscore_score?: OffNumber;
  nutriscore_version?: string;
  nutrition_grades?: string;
  nutriscore?: { '2023'?: OffNutriScore2023 };
  categories_tags?: string[];
  categories_hierarchy?: string[];
  compared_to_category?: string;
  ingredients_tags?: string[];
  labels_tags?: string[];
  misc_tags?: string[];
  allergens_tags?: string[];
  traces_tags?: string[];
  ingredients_analysis_tags?: string[];
  additives_tags?: string[];
  nutriments_estimated?: OffNutriments;
  states_tags?: string[];
  data_quality_errors_tags?: string[];
  last_modified_t?: number;
};

export type LookupResult = { kind: 'found'; product: OffProduct } | { kind: 'not_found' };

export type LookupErrorKind = 'offline' | 'timeout' | 'rate_limited' | 'server';

export class LookupError extends Error {
  constructor(
    public kind: LookupErrorKind,
    message: string
  ) {
    super(message);
    this.name = 'LookupError';
  }
}

/** Food barcodes (EAN-8, UPC-A/E, EAN-13, GTIN-14) are 8–14 digits. */
export function isValidBarcode(code: string): boolean {
  return /^\d{8,14}$/.test(code);
}

function userAgent(): string {
  const version = Constants.expoConfig?.version ?? '1.0.0';
  return `Macroyum/${version} (${Platform.OS}; ${CONTACT})`;
}

/** GET a JSON endpoint with OFF headers, a timeout and clear error kinds. */
async function offGet(pathAndQuery: string, signal?: AbortSignal, base = BASE_URL): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  // Browsers don't allow setting User-Agent; native platforms do.
  if (Platform.OS !== 'web') headers['User-Agent'] = userAgent();
  if (USE_STAGING) headers.Authorization = STAGING_AUTH;

  // Combine the caller's signal (screen closed) with our own timeout.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const onCallerAbort = () => controller.abort();
  signal?.addEventListener('abort', onCallerAbort);

  let response: Response;
  try {
    response = await fetch(`${base}${pathAndQuery}`, { headers, signal: controller.signal });
  } catch (error) {
    if (signal?.aborted) throw error; // caller cancelled; let them ignore it
    if (timedOut) throw new LookupError('timeout', 'The request took too long.');
    throw new LookupError('offline', 'Could not reach Open Food Facts.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }

  if (response.status === 429 || response.status === 503) {
    throw new LookupError('rate_limited', 'Open Food Facts is busy right now.');
  }

  let body: any = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON body; callers decide based on status.
  }
  return { status: response.status, body };
}

// ---------- Product lookup ----------

// Session cache: avoids re-requesting products when moving between screens.
const productCache = new Map<string, LookupResult>();

export async function lookupProduct(barcode: string, signal?: AbortSignal): Promise<LookupResult> {
  if (!isValidBarcode(barcode)) {
    return { kind: 'not_found' };
  }
  const cached = productCache.get(barcode);
  if (cached) return cached;
  // Two screens asking for the same barcode at once share one request. It isn't tied to either
  // caller's signal, so one screen closing doesn't cancel the other's lookup.
  let request = inFlight.get(barcode);
  if (!request) {
    request = fetchProduct(barcode).finally(() => inFlight.delete(barcode));
    inFlight.set(barcode, request);
  }
  return signal ? untilAborted(request, signal) : request;
}

const inFlight = new Map<string, Promise<LookupResult>>();

function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('Aborted'));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new Error('Aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

async function fetchProduct(barcode: string): Promise<LookupResult> {
  const { status, body } = await offGet(`/api/v3/product/${encodeURIComponent(barcode)}?fields=${PRODUCT_FIELDS}`);
  const resultId: string | undefined = body?.result?.id;

  let result: LookupResult;
  if (status >= 200 && status < 300 && resultId === 'product_found' && body?.product) {
    // A product without its code can't be logged or linked, so fall back to the barcode that was asked for.
    result = { kind: 'found', product: { ...(body.product as OffProduct), code: body.product.code || barcode } };
  } else if (status === 404 || resultId === 'product_not_found') {
    result = { kind: 'not_found' };
  } else {
    throw new LookupError('server', `Unexpected response (HTTP ${status}).`);
  }
  productCache.set(barcode, result);
  return result;
}

// ---------- Category search ----------

const SEARCH_PAGE_SIZE = 50;
const SEARCH_CACHE_MS = 10 * 60 * 1000;
// OFF allows 10 searches/min per IP; stay safely under it.
const SEARCH_LIMIT_PER_MINUTE = 8;

const searchCache = new Map<string, { at: number; products: OffProduct[] }>();
const searchTimestamps: number[] = [];

/**
 * Most-scanned products in one category (as a tag id like `en:chocolate-spreads`).
 * Cached for 10 minutes and throttled to respect OFF's search rate limit.
 */
export async function searchByCategory(categoryTag: string, signal?: AbortSignal): Promise<OffProduct[]> {
  const query = [
    `categories_tags=${encodeURIComponent(categoryTag)}`,
    `fields=${SEARCH_FIELDS}`,
    `page_size=${SEARCH_PAGE_SIZE}`,
    'sort_by=unique_scans_n',
  ].join('&');
  return cachedSearch(`category:${categoryTag}`, `/api/v2/search?${query}`, signal);
}

/**
 * Fallback: Open Food Facts' full-text product search (matches words in
 * product names, brands and categories), e.g. "roasted edamame". Uses the
 * same cache and rate limit as category search; called at most once per scan.
 */
export async function searchByText(terms: string, signal?: AbortSignal): Promise<OffProduct[]> {
  const query = [
    `search_terms=${encodeURIComponent(terms)}`,
    'search_simple=1',
    'action=process',
    'json=1',
    `fields=${SEARCH_FIELDS}`,
    `page_size=${SEARCH_PAGE_SIZE}`,
    'sort_by=unique_scans_n',
  ].join('&');
  return cachedSearch(`text:${terms.toLowerCase()}`, `/cgi/search.pl?${query}`, signal);
}

async function cachedSearch(key: string, pathAndQuery: string, signal?: AbortSignal): Promise<OffProduct[]> {
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return cached.products;

  const now = Date.now();
  while (searchTimestamps.length && now - searchTimestamps[0] > 60_000) searchTimestamps.shift();
  if (searchTimestamps.length >= SEARCH_LIMIT_PER_MINUTE) {
    throw new LookupError('rate_limited', 'Too many searches in the last minute.');
  }
  searchTimestamps.push(now);

  const { status, body } = await offGet(pathAndQuery, signal);
  if (status < 200 || status >= 300 || !Array.isArray(body?.products)) {
    throw new LookupError('server', `Unexpected search response (HTTP ${status}).`);
  }
  const products = body.products as OffProduct[];
  searchCache.set(key, { at: Date.now(), products });
  return products;
}

// ---------- Name search (the search bar) ----------

/**
 * Open Food Facts' own search service ("search-a-licious"), which ranks by how
 * well the product name matches — the older search endpoint mostly ranks by
 * popularity, so "eggs" returns cakes made with eggs. Same database, free.
 */
const NAME_SEARCH_URL = USE_STAGING ? 'https://search.openfoodfacts.net' : 'https://search.openfoodfacts.org';
const NAME_SEARCH_PAGE_SIZE = 20;
const NAME_SEARCH_LIMIT_PER_MINUTE = 10;
const nameSearchTimestamps: number[] = [];
const NAME_SEARCH_FIELDS = 'code,product_name,product_name_en,brands,quantity,image_front_small_url';

export type NameSearchPage = { products: OffProduct[]; total: number; totalIsExact: boolean; pageCount: number };

export async function searchByName(query: string, page: number, signal?: AbortSignal): Promise<NameSearchPage> {
  // Characters with special meaning in the search syntax become spaces, so any typed text is a plain search.
  const terms = query.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!terms) return { products: [], total: 0, totalIsExact: true, pageCount: 0 };
  const key = `name:${terms.toLowerCase()}:${page}`;
  const cached = nameSearchCache.get(key);
  if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return cached.page;

  const now = Date.now();
  while (nameSearchTimestamps.length && now - nameSearchTimestamps[0] > 60_000) nameSearchTimestamps.shift();
  if (nameSearchTimestamps.length >= NAME_SEARCH_LIMIT_PER_MINUTE) {
    throw new LookupError('rate_limited', 'Too many searches in the last minute.');
  }
  nameSearchTimestamps.push(now);

  const qs = [
    `q=${encodeURIComponent(terms)}`,
    `page=${page}`,
    `page_size=${NAME_SEARCH_PAGE_SIZE}`,
    `fields=${NAME_SEARCH_FIELDS}`,
  ].join('&');
  const { status, body } = await offGet(`/search?${qs}`, signal, NAME_SEARCH_URL);
  if (status < 200 || status >= 300 || !Array.isArray(body?.hits)) {
    throw new LookupError('server', `Unexpected search response (HTTP ${status}).`);
  }
  const products: OffProduct[] = body.hits
    .filter((h: any) => typeof h?.code === 'string' && h.code)
    .map((h: any) => ({ ...h, brands: brandText(h.brands) }));
  const result: NameSearchPage = {
    products,
    total: typeof body.count === 'number' ? body.count : products.length,
    totalIsExact: body.is_count_exact !== false,
    pageCount: typeof body.page_count === 'number' ? body.page_count : page,
  };
  nameSearchCache.set(key, { at: Date.now(), page: result });
  return result;
}

const nameSearchCache = new Map<string, { at: number; page: NameSearchPage }>();

/**
 * Full product data for a page of name-search results — the same fields
 * lookupProduct uses, so a result card and the details screen score exactly the
 * same data. One batch request; anything it doesn't return (or if it fails, e.g.
 * rate limited) is looked up one by one. Everything goes into the product cache,
 * so opening a result doesn't fetch it again. Unfindable barcodes are absent.
 */
export async function lookupProducts(codes: string[], signal?: AbortSignal): Promise<Map<string, OffProduct>> {
  const unique = [...new Set(codes.filter(isValidBarcode))].slice(0, 50);
  const missing = unique.filter((c) => !productCache.has(c));
  if (missing.length > 0) {
    const query = [`code=${missing.join(',')}`, `fields=${PRODUCT_FIELDS}`, `page_size=${missing.length}`].join('&');
    try {
      const products = await cachedSearch(`products:${missing.join(',')}`, `/api/v2/search?${query}`, signal);
      for (const p of products) if (p.code && missing.includes(p.code)) productCache.set(p.code, { kind: 'found', product: p });
    } catch (error) {
      if (signal?.aborted) throw error;
    }
    await Promise.all(missing.filter((c) => !productCache.has(c)).map((c) => lookupProduct(c, signal).catch(() => undefined)));
  }
  const found = new Map<string, OffProduct>();
  for (const c of unique) {
    const r = productCache.get(c);
    if (r?.kind === 'found') found.set(c, r.product);
  }
  return found;
}

/** The search service returns brands as tags like ["xx:GoGo squeeZ"]; show them as plain text. */
function brandText(brands: unknown): string | undefined {
  const list = Array.isArray(brands) ? brands : typeof brands === 'string' ? brands.split(',') : [];
  const text = list
    .filter((b): b is string => typeof b === 'string')
    .map((b) => b.replace(/^[a-z]{2}:/, '').trim())
    .filter(Boolean)
    .join(', ');
  return text || undefined;
}

/** The product's public Open Food Facts page, where anyone can correct its data. */
export function productPageUrl(code: string): string {
  return `https://world.openfoodfacts.org/product/${encodeURIComponent(code)}`;
}

/** Public Open Food Facts web page for a category (a real page, used for suggestions). */
export function categoryPageUrl(categoryTag: string): string {
  return `https://world.openfoodfacts.org/category/${encodeURIComponent(categoryTag.replace(/^en:/, ''))}`;
}
