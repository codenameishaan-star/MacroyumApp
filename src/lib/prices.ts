import { createLocalStore } from '@/lib/local-store';
import type { OffProduct } from '@/lib/open-food-facts';
import { isLiquid } from '@/lib/portions';

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/**
 * Prices the user typed in for products they bought, kept on this phone. Nothing is looked up online:
 * every value shown comes from a price the user entered and the pack size / nutrients Open Food Facts lists.
 */
export type Price = { amount: number; currency: string; paidOn: string };
type PriceState = { prices: Record<string, Price>; currency?: string };

export const MAX_PRICES = 500;
export const MAX_AMOUNT = 100000;
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'INR', 'JPY', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'MXN', 'BRL', 'ZAR', 'SGD', 'AED'] as const;

const EURO = ['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK'];
const BY_REGION: Record<string, string> = {
  US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', IN: 'INR', JP: 'JPY', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK',
  PL: 'PLN', MX: 'MXN', BR: 'BRL', ZA: 'ZAR', SG: 'SGD', AE: 'AED', ...Object.fromEntries(EURO.map((r) => [r, 'EUR'])),
};

/** Currency for a locale like "en-US" or "fr_FR", or undefined when the region isn't in the table (the user picks). */
export function currencyForLocale(locale: string | undefined): string | undefined {
  const region = locale?.match(/[-_]([A-Z]{2})(?:[-_@]|$)/)?.[1];
  return region ? BY_REGION[region] : undefined;
}

export function phoneCurrency(): string | undefined {
  try {
    return currencyForLocale(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return undefined;
  }
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** Reads a typed price like "3.49" or "3,49". Undefined when it isn't a sensible amount. */
export function parseAmount(text: string): number | undefined {
  const t = text.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return undefined;
  const n = Number(t);
  return n > 0 && n <= MAX_AMOUNT ? n : undefined;
}

export type Value = {
  /** g or ml, matching the basis of Open Food Facts' per-100 values; 'g or ml' when the data doesn't say which. */
  unit: 'g' | 'ml' | 'g or ml';
  per100?: number;
  per10gProtein?: number;
  per100kcal?: number;
};

/** What the price works out to. Each figure only when the pack size (and that nutrient) is listed. */
export function valueOf(price: Price, product: OffProduct): Value {
  const liquid = isLiquid(product);
  const unit = liquid === undefined ? 'g or ml' : liquid ? 'ml' : 'g';
  const size = num(product.product_quantity);
  if (!size || size <= 0) return { unit };
  const out: Value = { unit, per100: (price.amount / size) * 100 };
  const protein = num(product.nutriments?.proteins_100g);
  if (protein && protein > 0) out.per10gProtein = (price.amount / ((size / 100) * protein)) * 10;
  const kcal = num(product.nutriments?.['energy-kcal_100g']);
  if (kcal && kcal > 0) out.per100kcal = (price.amount / ((size / 100) * kcal)) * 100;
  return out;
}

export function parsePrices(data: unknown): PriceState {
  const raw = (data as any)?.prices;
  const prices: Record<string, Price> = {};
  if (raw && typeof raw === 'object') {
    for (const [code, p] of Object.entries(raw as Record<string, any>).slice(0, MAX_PRICES)) {
      if (!/^\d{8,14}$/.test(code)) continue;
      if (typeof p?.amount !== 'number' || !(p.amount > 0 && p.amount <= MAX_AMOUNT)) continue;
      if (typeof p.currency !== 'string' || !/^[A-Z]{3}$/.test(p.currency)) continue;
      if (typeof p.paidOn !== 'string' || Number.isNaN(Date.parse(p.paidOn))) continue;
      prices[code] = { amount: p.amount, currency: p.currency, paidOn: p.paidOn };
    }
  }
  const currency = typeof (data as any)?.currency === 'string' && /^[A-Z]{3}$/.test((data as any).currency) ? (data as any).currency : undefined;
  return { prices, ...(currency ? { currency } : {}) };
}

const store = createLocalStore<PriceState>('prices', { prices: {} }, parsePrices);
export const usePrices = store.use;

export function savePrice(barcode: string, amount: number, currency: string, now = new Date()) {
  return store.update((s) => {
    const prices = { ...s.prices, [barcode]: { amount, currency, paidOn: now.toISOString() } };
    // Keep the newest MAX_PRICES.
    const kept = Object.entries(prices).sort((a, b) => Date.parse(b[1].paidOn) - Date.parse(a[1].paidOn)).slice(0, MAX_PRICES);
    return { prices: Object.fromEntries(kept), currency };
  });
}

export function removePrice(barcode: string) {
  return store.update((s) => {
    const { [barcode]: _gone, ...prices } = s.prices;
    return { ...s, prices };
  });
}
