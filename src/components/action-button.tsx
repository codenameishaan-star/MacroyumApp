import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import type { PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { PressableScale } from '@/components/ui';

export function ActionButton({
  label,
  variant,
  onPress,
  colors,
  accessibilityHint,
  disabled = false,
  loading = false,
}: {
  label: string;
  variant: 'primary' | 'secondary';
  onPress: () => void;
  colors: PaletteColors;
  accessibilityHint?: string;
  /** Optional: greys the button out and ignores taps. */
  disabled?: boolean;
  /** Optional: shows a spinner and ignores taps. */
  loading?: boolean;
}) {
  const isPrimary = variant === 'primary';
  const inactive = disabled || loading;
  const textColor = isPrimary ? colors.onPrimary : colors.chipText;
  return (
    <PressableScale
      onPress={onPress}
      haptic={isPrimary ? 'press' : 'tap'}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={[
        styles.button,
        isPrimary
          ? { backgroundColor: colors.primary }
          : { backgroundColor: colors.chip, borderColor: colors.cardBorder, borderWidth: 1.5 },
        disabled && !loading && styles.disabled,
      ]}>
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[styles.text, { color: textColor }]}>{label}</Text>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    flex: 1,
    minHeight: 54,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
  },
  // White on mint is 3.3:1, readable only as large text (WCAG: 18.66px+ bold), so primary labels are 19 bold.
  text: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
});
