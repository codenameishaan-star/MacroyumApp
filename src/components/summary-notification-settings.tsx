import { useState } from 'react';
import { Platform, StyleSheet, Switch, Text, View } from 'react-native';

import { Type, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { setSummaryNotify, useAppPrefs, type SummaryNotify } from '@/lib/app-prefs';
import { requestReminderPermission } from '@/lib/suggestion-reminders';

const ROWS: { key: keyof SummaryNotify; label: string; when: string }[] = [
  { key: 'week', label: 'Weekly summary', when: 'Monday morning, for the week that just ended' },
  { key: 'month', label: 'Monthly summary', when: 'On the 1st, for the month that just ended' },
  { key: 'year', label: 'Yearly summary', when: 'On 1 January, for the year that just ended' },
];

/**
 * Separate on/off switches for "summary ready" notifications. Permission is asked only when one is turned on.
 * The root layout keeps the scheduled notifications in step with these settings.
 */
export function SummaryNotificationSettings({ colors }: { colors: PaletteColors }) {
  const settings = useAppPrefs().prefs.summaryNotify;
  const [message, setMessage] = useState<string | null>(null);

  const toggle = async (key: keyof SummaryNotify, on: boolean) => {
    setMessage(null);
    if (on && !(await requestReminderPermission())) {
      setMessage('Notifications are off for Macroyum. You can allow them in your phone’s Settings, then turn this on again.');
      return;
    }
    await setSummaryNotify({ ...settings, [key]: on });
  };

  if (Platform.OS === 'web') {
    return <Text style={[Type.small, { color: colors.textSecondary }]}>Summary notifications work in the phone app only.</Text>;
  }

  return (
    <View style={styles.wrap}>
      <Text style={[Type.subheading, { color: colors.text }]}>Nutrition summary notifications</Text>
      {ROWS.map((row) => (
        <View key={row.key} style={styles.row}>
          <View style={styles.flex}>
            <Text style={[Type.body, { color: colors.text }]}>{row.label}</Text>
            <Text style={[Type.small, { color: colors.textSecondary }]}>{row.when}</Text>
          </View>
          <Switch value={settings[row.key]} onValueChange={(v) => void toggle(row.key, v)} accessibilityLabel={row.label} />
        </View>
      ))}
      {message && <Text style={[Type.small, { color: colors.errorText }]} accessibilityLiveRegion="polite">{message}</Text>}
      <Text style={[Type.small, { color: colors.textSecondary }]}>
        These are reminders scheduled on this phone. They say only that a summary is ready — no amounts or health details — and open it in Daily Health.
        The summary is worked out when you open the app, so a notification can arrive even if you logged nothing that period. They arrive at 9 am, or when your quiet hours end;
        they’re set up a few weeks ahead each time you open Macroyum, and stop if you sign out.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  flex: { flex: 1 },
});
