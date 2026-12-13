import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { SummaryNotify } from '@/lib/app-prefs';
import type { HabitSettings } from '@/lib/food-log';
import { dayKey, periodOf, shiftPeriod, type PeriodKind } from '@/lib/nutrition-summary';

/**
 * Optional "your summary is ready" notifications for finished weeks, months and years.
 * Local notifications scheduled on this phone (no server, no paid service). They contain no
 * nutrition or health details; tapping one opens Daily Health on the period that just ended.
 * The summary itself is worked out when the app opens, from the user's own logs.
 * A few are scheduled ahead so they still arrive if the app isn't opened for a while.
 */

const PREFIX = 'macroyum-summary-';
const PREFERRED_HOUR = 9;
const AHEAD: Record<Exclude<PeriodKind, 'day'>, number> = { week: 4, month: 3, year: 1 };
const TITLE: Record<Exclude<PeriodKind, 'day'>, string> = {
  week: 'Your weekly nutrition summary is ready',
  month: 'Your monthly nutrition summary is ready',
  year: 'Your yearly nutrition summary is ready',
};

type Quiet = Pick<HabitSettings['notify'], 'quietStart' | 'quietEnd'>;

function inQuiet(hour: number, q: Quiet) {
  if (q.quietStart === q.quietEnd) return false;
  return q.quietStart < q.quietEnd ? hour >= q.quietStart && hour < q.quietEnd : hour >= q.quietStart || hour < q.quietEnd;
}

export type PlannedSummary = { id: string; at: Date; kind: Exclude<PeriodKind, 'day'>; url: string };

/** When each enabled summary should arrive: the morning after a period ends, moved out of quiet hours. */
export function plannedSummaries(settings: SummaryNotify, quiet: Quiet, now = new Date()): PlannedSummary[] {
  let hour = PREFERRED_HOUR;
  for (let i = 0; i < 24 && inQuiet(hour, quiet); i++) hour = (hour + 1) % 24;
  const out: PlannedSummary[] = [];
  for (const kind of ['week', 'month', 'year'] as const) {
    if (!settings[kind]) continue;
    let completed = periodOf(kind, now);
    for (let n = 0; n < AHEAD[kind]; n++, completed = shiftPeriod(completed, 1)) {
      const at = new Date(completed.end);
      at.setHours(hour, 0, 0, 0);
      if (at <= now) continue;
      const start = dayKey(completed.start);
      // The id names the finished period, so rescheduling never makes a second one for it.
      out.push({ id: `${PREFIX}${kind}-${start}`, at, kind, url: `/health?period=${kind}&start=${start}` });
    }
  }
  return out;
}

/** Brings scheduled summary notifications in line with the settings. Returns 'no_permission' when they can't be shown. */
export async function syncSummaryNotifications(settings: SummaryNotify, quiet: Quiet, now = new Date()): Promise<'off' | 'scheduled' | 'no_permission'> {
  if (Platform.OS === 'web') return 'off';
  const wanted = plannedSummaries(settings, quiet, now);
  const scheduled = (await Notifications.getAllScheduledNotificationsAsync()).filter((n) => n.identifier.startsWith(PREFIX));
  const granted = wanted.length > 0 && (await Notifications.getPermissionsAsync()).granted;
  const keep = new Set(granted ? wanted.map((w) => w.id) : []);
  for (const n of scheduled) if (!keep.has(n.identifier)) await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => undefined);
  if (wanted.length === 0) return 'off';
  if (!granted) return 'no_permission';
  const existing = new Set(scheduled.map((n) => n.identifier));
  for (const w of wanted) {
    if (existing.has(w.id)) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: w.id,
      // Private: no amounts, scores or health details on the lock screen.
      content: { title: TITLE[w.kind], body: 'Open Macroyum to see it.', data: { url: w.url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: w.at },
    });
  }
  return 'scheduled';
}

export async function cancelSummaryNotifications() {
  if (Platform.OS === 'web') return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) if (n.identifier.startsWith(PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => undefined);
}

/** Reads `/health?period=week&start=2026-12-07` from a notification. */
export function summaryRoute(url: unknown): { period: string; start: string } | null {
  const m = typeof url === 'string' ? /^\/health\?period=(week|month|year)&start=(\d{4}-\d{2}-\d{2})$/.exec(url) : null;
  return m ? { period: m[1], start: m[2] } : null;
}
