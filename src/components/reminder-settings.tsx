import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { TasteChip } from '@/components/taste-chip';
import { Type, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { saveHabits, type HabitSettings, type NotifyFrequency } from '@/lib/food-log';
import { requestReminderPermission } from '@/lib/suggestion-reminders';

const FREQUENCIES: { id: NotifyFrequency; label: string }[] = [
  { id: 'daily', label: 'At most daily' },
  { id: 'every3days', label: 'Every 3 days' },
  { id: 'weekly', label: 'Weekly' },
];
const QUIET_STARTS = [20, 21, 22, 23];
const QUIET_ENDS = [6, 7, 8, 9];

/**
 * Suggestion reminder settings (saved with the account's habit settings).
 * Notification permission is asked only when the user turns reminders on.
 * The reminder itself is scheduled by the Food Tracking tab, which has the suggestions.
 */
export function ReminderSettings({ habits, colors }: { habits: HabitSettings; colors: PaletteColors }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const notify = habits.notify;

  const update = async (next: HabitSettings) => {
    try {
      await saveHabits(next);
    } catch {
      Alert.alert('Couldn’t save', 'Check your connection and try again.');
    }
  };

  const toggle = async () => {
    setMessage(null);
    if (notify.enabled) return update({ ...habits, notify: { ...notify, enabled: false } });
    setBusy(true);
    const granted = await requestReminderPermission().catch(() => false);
    setBusy(false);
    if (!granted) {
      setMessage('Notifications are blocked for Macroyum. To use reminders, allow notifications for Expo Go / Macroyum in your phone’s Settings.');
      return;
    }
    await update({ ...habits, notify: { ...notify, enabled: true } });
  };

  return (
    <View style={styles.wrap}>
      <Text style={[Type.body, { color: colors.text }]}>Optional. Get a notification when there’s a new food suggestion for your taste.</Text>
      <ActionButton
        label={notify.enabled ? 'Turn reminders off' : 'Turn reminders on'}
        variant={notify.enabled ? 'secondary' : 'primary'}
        onPress={() => void toggle()}
        loading={busy}
        colors={colors}
      />
      {notify.enabled && (
        <>
          <ChipGroup title="How often" colors={colors}>
            {FREQUENCIES.map((f) => (
              <TasteChip key={f.id} label={f.label} selected={notify.frequency === f.id} onPress={() => void update({ ...habits, notify: { ...notify, frequency: f.id } })} colors={colors} />
            ))}
          </ChipGroup>
          <ChipGroup title="Quiet hours start" colors={colors}>
            {QUIET_STARTS.map((h) => (
              <TasteChip key={h} label={hourLabel(h)} selected={notify.quietStart === h} onPress={() => void update({ ...habits, notify: { ...notify, quietStart: h } })} colors={colors} />
            ))}
          </ChipGroup>
          <ChipGroup title="Quiet hours end" colors={colors}>
            {QUIET_ENDS.map((h) => (
              <TasteChip key={h} label={hourLabel(h)} selected={notify.quietEnd === h} onPress={() => void update({ ...habits, notify: { ...notify, quietEnd: h } })} colors={colors} />
            ))}
          </ChipGroup>
        </>
      )}
      {message && <Text style={[Type.small, { color: colors.errorText }]}>{message}</Text>}
      <Text style={[Type.small, { color: colors.textSecondary }]}>
        Reminders are scheduled on this phone only, when you open Food Tracking. If the app isn’t opened, no new reminders
        arrive. The same food is never suggested twice in a row.
      </Text>
    </View>
  );
}

function ChipGroup({ title, colors, children }: { title: string; colors: PaletteColors; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={[Type.subheading, { color: colors.text }]}>{title}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function hourLabel(h: number) {
  return new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  group: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
