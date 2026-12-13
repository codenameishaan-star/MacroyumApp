/**
 * Openly licensed food photos from Wikimedia Commons (free API, no key), for foods
 * that have no photo of their own in Open Food Facts.
 *
 * These are photos of the same kind of food, never of the product itself, so the UI
 * always labels them "Similar food photo". A photo is used only when:
 *  - its licence allows use in an app with credit (CC0, public domain, CC BY, CC BY-SA — no NC/ND),
 *  - its title contains every word of the search term and few other words (so "greek yogurt
 *    cake" isn't used for greek yogurt),
 *  - its title doesn't name the product's brand or look like a logo, label or package.
 * No match → the caller shows the bundled category illustration instead.
 *
 * Pure logic plus fetch only (no React Native imports), so it can be tested in Node.
 */

export type LicensedImage = {
  url: string;
  /** Commons file page, which has the full licence and author details. */
  pageUrl: string;
  title: string;
  author: string;
  license: string;
  licenseUrl?: string;
  /** The search term the photo matched, e.g. "yogurt". */
  term: string;
};

export type ImageLookup = {
  /** Stable key so the same product always gets the same image, e.g. its barcode. */
  key: string;
  name?: string;
  brand?: string;
  categories?: string[];
};

const API = 'https://commons.wikimedia.org/w/api.php';
// Wikimedia asks API clients to identify themselves; this carries no personal data.
export const USER_AGENT = 'Macroyum/1.0 (food photo lookup; React Native app)';
const THUMB_WIDTH = 640;
const ALLOWED_LICENSE = /^(cc0|pd|public domain|cc[- ]by(-sa)?([- ]\d(\.\d)?)?([- ][a-z]{2,})?)$/i;
const BLOCKED_TITLE = /\b(logo|logos|label|labels|packag\w*|pack|packs|packet|packets|bag|bags|box|boxes|carton|cartons|tin|tins|can|cans|bottle|bottles|tub|tubs|wrapper|brand|brands|advert\w*|poster|diagram|map|chart|sign|menu|screenshot|icon|barcode|shelf|shelves|supermarket|store|shop|nutrition|facts)\b/i;
const STOP = new Set([
  'and', 'with', 'the', 'of', 'in', 'a', 'an', 'for', 'from', 'to', 'de', 'la', 'le', 'et', 'au', 'aux', 'du', 'des',
  'organic', 'bio', 'natural', 'original', 'classic', 'premium', 'light', 'lite', 'low', 'fat', 'free', 'reduced',
  'sugar', 'no', 'added', 'style', 'flavour', 'flavor', 'flavoured', 'flavored', 'pack', 'family', 'size', 'mini',
  'new', 'fresh', 'whole', 'plain', 'extra', 'value', 'brand', 'jpg', 'jpeg', 'png', 'file', 'photo', 'image',
]);

/** Every word of a photo title, including short ones and text in brackets ("Apple II", "Biscuit (keramiek)"); numbers dropped. */
function titleTokens(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !/^\d+$/.test(w) && !/^\d+(ml|cl|g|kg|l|px)$/.test(w));
}

/** Lower-case words without accents, digits or units. */
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !/^(g|kg|ml|cl|l|oz|lb|pcs|x)$/.test(w));
}

/** Rough singular: "cookies" → "cookie", "tomatoes" → "tomato", "berries" → "berry". */
const IE_PLURALS = new Set(['cookies', 'brownies', 'smoothies', 'pies', 'veggies', 'goodies', 'sweeties', 'calories', 'hoagies']);
function stem(w: string): string {
  if (IE_PLURALS.has(w)) return w.slice(0, -1);
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(oes|ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  return w;
}

/** Search terms, most specific first: the food's name without brand words, then its most specific category. */
export function searchTerms(lookup: ImageLookup): string[] {
  const brandWords = new Set(words(lookup.brand ?? '').map(stem));
  const nameWords = [...new Set(words(lookup.name ?? '').filter((w) => !STOP.has(w) && !brandWords.has(stem(w))))];
  const terms: string[] = [];
  // The generic category comes first ("hazelnut spread" rather than a brand-like name such as "Nutella").
  const category = [...(lookup.categories ?? [])].reverse().find((t) => t.startsWith('en:') && !/-and-|based|products|foods$|snacks$|beverages$/.test(t));
  if (category) {
    const catWords = words(category.slice(3).replace(/-/g, ' ')).filter((w) => !STOP.has(w));
    if (catWords.length > 0 && catWords.length <= 2) terms.push(catWords.join(' '));
  }
  // Then the name, only when there's no category: a name alone can be a brand ("Nutella", "Cheerios").
  // Keep it short: long product names rarely match a photo title.
  if (terms.length > 0) {
    // category found: skip the name
  } else if (nameWords.length > 0 && nameWords.length <= 3) terms.push(nameWords.join(' '));
  else if (nameWords.length > 3) terms.push(nameWords.slice(-2).join(' '));
  // Last resort: the main food word of each term ("greek yogurt" → "yogurt"), still the same food.
  for (const t of [...terms]) {
    const last = t.split(' ').pop();
    if (last && last !== t) terms.push(last);
  }
  return [...new Set(terms.map((t) => t.split(' ').map(stem).join(' ')))];
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();
}

// A Commons file must be filed under at least one food-related category, so "crisp" can't match a portrait of someone named Crisp.
const FOOD_CATEGORY = /\b(foods?|cuisine|dishes|fruits?|vegetables?|snack foods|beverages|juices?|desserts?|breads?|cheeses?|dairy products|yog(h)?urts?|meat|seafood|breakfast cereals|cereal grains|rice|pasta|noodles|legumes|edible nuts|soups?|chocolate|confectionery|candy|cakes|pastries|ingredients|berries|sauces|condiments|spices|culinary herbs|drinks)\b/i;
// The only words a photo title may contain besides the food itself: plain descriptions that don't
// change what the food is. "Fortune cookie", "banana ketchup" or "Yasuda yogurt" (a brand) are rejected.
const NEUTRAL = new Set([
  'single', 'slice', 'sliced', 'slices', 'half', 'halve', 'cut', 'chopped', 'diced', 'bunch', 'pile', 'heap', 'stack',
  'bowl', 'plate', 'dish', 'jar', 'glass', 'cup', 'spoon', 'close', 'closeup', 'macro', 'detail', 'isolated', 'white',
  'background', 'raw', 'ripe', 'fresh', 'cooked', 'boiled', 'fried', 'roasted', 'baked', 'steamed', 'dried', 'piece',
  'serving', 'portion', 'top', 'view', 'side', 'cross', 'section', 'kitchen', 'table', 'homemade', 'home', 'some',
  'several', 'two', 'three', 'one', 'few', 'pieces', 'geograph', 'org', 'uk', 'com', 'www', 'img', 'dsc', 'dscn',
  'imag', 'pxl', 'jpg', 'edit', 'cropped', 'crop', 'version', 'cooking', 'food', 'on', 'at', 'by', 'its',
]);
// After these (following the food), the rest of the title is a place, e.g. "peanut butter from Poland".
const PLACE_LINK = new Set(['from', 'in', 'at']);
const MAX_EXTRA_WORDS = 6;

type CommonsPage = {
  index?: number;
  title: string;
  categories?: { title: string }[];
  imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; mime?: string; extmetadata?: Record<string, { value?: string }> }[];
};

/** Picks the best acceptable photo for a term from a Commons API response, or null. */
export function pickImage(pages: CommonsPage[], term: string, brand?: string): LicensedImage | null {
  const termWords = words(term).map(stem);
  const brandWords = new Set(words(brand ?? '').map(stem).filter((w) => !termWords.includes(w)));
  let best: { image: LicensedImage; extra: number; index: number } | null = null;

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const meta = info?.extmetadata ?? {};
    const license = (meta.License?.value ?? '').trim();
    const url = info?.thumburl ?? info?.url;
    if (!info || !url || !/^https:\/\//.test(url) || !/^image\/(jpeg|png|webp)$/.test(info.mime ?? '')) continue;
    if (!ALLOWED_LICENSE.test(license) || /\b(nc|nd)\b/i.test(license)) continue;

    const title = page.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '');
    if (BLOCKED_TITLE.test(title)) continue;
    const titleWords = titleTokens(title).map(stem);
    if (titleWords.some((w) => brandWords.has(w))) continue;
    if (!termWords.every((w) => titleWords.includes(w))) continue;
    const rawWords = titleTokens(title);
    const lastTermAt = titleWords.findLastIndex((w) => termWords.includes(w));
    let place = false;
    let fits = true;
    rawWords.forEach((raw, i) => {
      const w = titleWords[i];
      if (termWords.includes(w) || STOP.has(raw) || NEUTRAL.has(w) || NEUTRAL.has(raw) || place) {
        if (i > lastTermAt && PLACE_LINK.has(raw)) place = true;
        return;
      }
      fits = false;
    });
    if (!fits) continue;
    // Filed under a food category, or under a category named after the food itself ("Bananas", "Yogurt in Japan").
    const cats = (page.categories ?? []).map((c) => c.title.replace(/^Category:/, ''));
    const namedAfterFood = (c: string) => {
      const cw = titleTokens(c).map(stem);
      if (!termWords.every((w, i) => cw[i] === w)) return false;
      const rest = cw.slice(termWords.length);
      return rest.length === 0 || ['in', 'of', 'from', 'food', 'fruit', 'dish'].includes(rest[0]);
    };
    if (!cats.some((c) => FOOD_CATEGORY.test(c) || namedAfterFood(c))) continue;
    const extra = titleWords.filter((w) => !termWords.includes(w) && !STOP.has(w)).length;
    if (extra > MAX_EXTRA_WORDS) continue;

    const author = stripHtml(meta.Artist?.value ?? '') || 'Unknown author';
    const image: LicensedImage = {
      url,
      pageUrl: info.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
      title,
      author: author.slice(0, 80),
      license: stripHtml(meta.LicenseShortName?.value ?? license),
      licenseUrl: meta.LicenseUrl?.value,
      term,
    };
    const index = page.index ?? 99;
    if (!best || extra < best.extra || (extra === best.extra && index < best.index)) best = { image, extra, index };
  }
  return best?.image ?? null;
}

export function commonsSearchUrl(term: string): string {
  const query = `${words(term).map((w) => `intitle:${w}`).join(' ')} filetype:bitmap`;
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '6',
    gsrlimit: '40',
    prop: 'imageinfo|categories',
    clshow: '!hidden',
    cllimit: 'max',
    iiprop: 'url|extmetadata|mime',
    iiurlwidth: String(THUMB_WIDTH),
    iiextmetadatafilter: 'License|LicenseShortName|LicenseUrl|Artist',
    origin: '*',
  });
  return `${API}?${params.toString()}`;
}

/**
 * Searches Commons for each term in turn. Returns the first acceptable photo,
 * null when none fits, and throws on network/server errors (so they aren't cached as "none").
 */
export async function findLicensedImage(lookup: ImageLookup, signal?: AbortSignal): Promise<LicensedImage | null> {
  for (const term of searchTerms(lookup)) {
    const response = await fetch(commonsSearchUrl(term), {
      signal,
      headers: { 'Api-User-Agent': USER_AGENT, 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Commons ${response.status}`);
    const data = await response.json();
    const found = pickImage(data?.query?.pages ?? [], term, lookup.brand);
    if (found) return found;
  }
  return null;
}
