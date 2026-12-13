/**
 * Features that may need a subscription later. Every feature is available for
 * now — there's no paywall and no payment processing. A future subscription
 * check goes in `hasFeature`; screens already ask it before showing these.
 */
export type Feature = 'foodLogging' | 'photoLogging';

export function hasFeature(_feature: Feature): boolean {
  return true;
}
