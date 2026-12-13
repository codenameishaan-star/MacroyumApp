import { File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import { type Href, router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useAppPrefs } from '@/lib/app-prefs';
import { useAuth } from '@/lib/auth';
import { DEFAULT_HABITS, useFoodLog } from '@/lib/food-log';
import { cancelSummaryNotifications, summaryRoute, syncSummaryNotifications } from '@/lib/summary-notifications';

import type { HabitSettings, NotifyFrequency } from '@/lib/food-log';

/**
 * Optional suggestion reminders — local notifications scheduled on this phone
 * (no push server, no paid service). One reminder is scheduled at a time, for a
 * food not suggested last time, outside quiet hours. A new one is only
 * scheduled while the app runs, so none arrive if the app isn't opened.
 */

const ID = 'macroyum-suggestion';
const PREFERRED_HOUR = 12;
const MIN_TASTE_FIT = 50;
const INTERVAL_DAYS: Record<NotifyFrequency, number> = { daily: 1, every3days: 3, weekly: 7 };

export type ReminderCandidate = { code: string; name: string; tasteFit: number; checkIngredients: boolean };
type Sent = { code: string; at: string };

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

function inQuiet(hour: number, start: number, end: number) {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** When the next reminder may fire: after the chosen interval, at midday or when quiet hours end. */
export function nextReminderTime(notify: HabitSettings['notify'], lastAt: Date | undefined, now: Date): Date {
  const earliest = new Date(Math.max(now.getTime() + 30 * 60_000, lastAt ? lastAt.getTime() + INTERVAL_DAYS[notify.frequency] * 86_400_000 : 0));
  let hour = PREFERRED_HOUR;
  for (let i = 0; i < 24 && inQuiet(hour, notify.quietStart, notify.quietEnd); i++) hour = (hour + 1) % 24;
  const at = new Date(earliest);
  at.setHours(hour, 0, 0, 0);
  if (at < earliest) at.setDate(at.getDate() + 1);
  return at;
}

/** Picks a relevant food that wasn't the last one sent; null when there's nothing worth a notification. */
export function pickReminder(candidates: readonly ReminderCandidate[], lastCode: string | undefined): ReminderCandidate | null {
  return candidates.find((c) => c.tasteFit >= MIN_TASTE_FIT && !c.checkIngredients && c.code !== lastCode) ?? null;
}

const stateFile = () => new File(Paths.document, 'suggestion-reminder.json');

async function readSent(): Promise<Sent | undefined> {
  try {
    const file = stateFile();
    const raw = file.exists ? JSON.parse(await file.text()) : undefined;
    return typeof raw?.code === 'string' && typeof raw?.at === 'string' ? raw : undefined;
  } catch {
    return undefined;
  }
}

/** Asks for permission — only call after the user turns reminders on. */
export async function requestReminderPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function cancelReminders() {
  await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
}

/**
 * Keeps the single scheduled reminder in step with the settings and current
 * suggestions. Returns what happened, for the settings screen to show.
 */
export async function syncReminder(
  notify: HabitSettings['notify'],
  candidates: readonly ReminderCandidate[] | undefined,
  now = new Date()
): Promise<{ status: 'off' | 'no_permission' | 'nothing_new' | 'scheduled' | 'unchanged'; at?: Date }> {
  if (!notify.enabled || Platform.OS === 'web') {
    await cancelReminders();
    return { status: 'off' };
  }
  if (!(await Notifications.getPermissionsAsync()).granted) {
    await cancelReminders();
    return { status: 'no_permission' };
  }
  const sent = await readSent();
  const pending = (await Notifications.getAllScheduledNotificationsAsync()).some((n) => n.identifier === ID);
  // A reminder is still waiting: keep it, unless suggestions are known and it no longer qualifies.
  if (pending && sent && (!candidates || candidates.some((c) => c.code === sent.code && pickReminder([c], undefined)))) {
    return { status: 'unchanged', at: new Date(sent.at) };
  }
  if (!candidates) return { status: 'nothing_new' };
  const pick = pickReminder(candidates, sent?.code);
  if (!pick) {
    await cancelReminders();
    return { status: 'nothing_new' };
  }
  // The previous reminder fired (or was replaced) — space the next one from it.
  const lastAt = sent && new Date(sent.at) <= now ? new Date(sent.at) : undefined;
  const at = nextReminderTime(notify, lastAt, now);
  await cancelReminders();
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: {
      title: 'A food that may suit your taste',
      body: `${pick.name} — tap to see why it was suggested. A general suggestion, not dietary advice.`,
      data: { url: '/habits' },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
  });
  await stateFile().write(JSON.stringify({ code: pick.code, at: at.toISOString() } satisfies Sent));
  return { status: 'scheduled', at };
}

function openFromNotification(url: unknown) {
  if (url === '/habits') return router.navigate('/habits' as Href);
  const summary = summaryRoute(url);
  if (summary) router.navigate({ pathname: '/health', params: summary } as Href);
}

/**
 * Mount once (root layout): tapping a reminder opens Food Tracking, a summary notification opens Daily Health
 * on its period (also when the tap launched the app); signing out cancels both; summary notifications follow
 * the settings on this phone and the quiet hours on the account.
 */
export function useReminderLifecycle() {
  const auth = useAuth();
  const prefs = useAppPrefs();
  const log = useFoodLog();
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => openFromNotification(response.notification.request.content.data?.url));
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        openFromNotification(response.notification.request.content.data?.url);
        return Notifications.clearLastNotificationResponseAsync();
      })
      .catch(() => undefined);
    return () => sub.remove();
  }, []);
  const settings = prefs.prefs.summaryNotify;
  const quiet = log.status === 'ready' ? log.habits.notify : DEFAULT_HABITS.notify;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (auth.status === 'signed_out') void cancelSummaryNotifications().catch(() => undefined);
    else if (auth.status === 'signed_in' && prefs.status === 'ready') void syncSummaryNotifications(settings, quiet).catch(() => undefined);
  }, [auth.status, prefs.status, settings, quiet.quietStart, quiet.quietEnd]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // The reminder names a food from this account's suggestions; don't leave it for whoever uses the phone next.
    if (auth.status === 'signed_out' && Platform.OS !== 'web') void cancelReminders();
  }, [auth.status]);
}
