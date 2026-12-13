import { dayKey, periodDays, periodOf, type Period } from '@/lib/nutrition-summary';

/**
 * Pure maths behind Macroyum's charts, kept apart from drawing so it can be tested.
 * Charts only ever show values passed in: logged or listed data, never samples.
 */

export function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** Circle geometry for a progress ring: radius, circumference and the dash offset for `fraction` filled. */
export function ringGeometry(size: number, stroke: number, fraction: number) {
  const r = Math.max(0, (size - stroke) / 2);
  const c = 2 * Math.PI * r;
  return { r, c, offset: c * (1 - clamp01(fraction)) };
}

/** Bar heights as fractions of the tallest bar. Empty or all-zero data gives all zeros. */
export function barFractions(values: readonly number[]): number[] {
  const max = Math.max(0, ...values.filter(Number.isFinite));
  return values.map((v) => (max > 0 && Number.isFinite(v) ? clamp01(v / max) : 0));
}

/**
 * A meter's scale: the reference sits at 80% of the track (so amounts above it still fit),
 * unless the amount is larger, in which case the amount fills the track.
 */
export function meterScale(value: number, reference: number): { fill: number; marker: number } {
  if (!(reference > 0) || !Number.isFinite(value) || value < 0) return { fill: 0, marker: 0 };
  const max = Math.max(reference / 0.8, value);
  return { fill: clamp01(value / max), marker: clamp01(reference / max) };
}

export type ChartPoint = { key: string; label: string; longLabel: string; value: number; date: Date };

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });
const WEEKDAY_LONG = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'narrow' });
const MONTH_LONG = new Intl.DateTimeFormat(undefined, { month: 'long' });

/**
 * Entries per day of a week or month, or per month of a year, from log times.
 * Days still to come in the current period are left out, so nothing looks like "zero" before it happened.
 */
export function entriesOverPeriod(eatenAt: readonly string[], period: Period, now = new Date()): ChartPoint[] {
  const counts = new Map<string, number>();
  for (const iso of eatenAt) {
    const t = new Date(iso);
    if (!(t >= period.start && t < period.end)) continue;
    const key = period.kind === 'year' ? `${t.getFullYear()}-${t.getMonth()}` : dayKey(t);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const points: ChartPoint[] = [];
  if (period.kind === 'year') {
    for (let m = 0; m < 12; m++) {
      const date = new Date(period.start.getFullYear(), m, 1);
      if (date > now) break;
      const key = `${date.getFullYear()}-${m}`;
      points.push({ key, label: MONTH.format(date), longLabel: MONTH_LONG.format(date), value: counts.get(key) ?? 0, date });
    }
    return points;
  }
  const { elapsed } = periodDays(period, now);
  for (let i = 0; i < elapsed; i++) {
    const date = new Date(period.start.getFullYear(), period.start.getMonth(), period.start.getDate() + i);
    const key = dayKey(date);
    points.push({ key, label: period.kind === 'month' ? String(date.getDate()) : WEEKDAY.format(date), longLabel: WEEKDAY_LONG.format(date), value: counts.get(key) ?? 0, date });
  }
  return points;
}

/** Monday–Sunday of the week containing `date`, with entry counts (future days counted as 0 but flagged). */
export function weekStrip(eatenAt: readonly string[], date: Date, now = new Date()) {
  const week = periodOf('week', date);
  const counts = new Map<string, number>();
  for (const iso of eatenAt) {
    const t = new Date(iso);
    if (t >= week.start && t < week.end) counts.set(dayKey(t), (counts.get(dayKey(t)) ?? 0) + 1);
  }
  const today = dayKey(now);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(week.start.getFullYear(), week.start.getMonth(), week.start.getDate() + i);
    const key = dayKey(d);
    return { key, date: d, count: counts.get(key) ?? 0, isToday: key === today, isFuture: d > now && key !== today };
  });
}

/** A short spoken summary of a bar chart, for screen readers. */
export function barsSummary(points: readonly ChartPoint[], unit: 'day' | 'month'): string {
  if (points.length === 0) return 'No data yet.';
  const withEntries = points.filter((p) => p.value > 0);
  if (withEntries.length === 0) return `No entries on any ${unit} so far.`;
  const top = withEntries.reduce((a, b) => (b.value > a.value ? b : a));
  const units = unit === 'day' ? 'days' : 'months';
  return `Entries on ${withEntries.length} of ${points.length} ${units}. Most: ${top.value} on ${top.longLabel}.`;
}
