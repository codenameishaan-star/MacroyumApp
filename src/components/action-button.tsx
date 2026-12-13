import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import type { PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';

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
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        isPrimary
          ? { backgroundColor: colors.primary }
          : { backgroundColor: colors.chip, borderColor: colors.cardBorder, borderWidth: 1.5 },
        disabled && !loading && styles.disabled,
        pressed && !inactive && styles.pressed,
      ]}>
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[styles.text, { color: textColor }]}>{label}</Text>
      )}
    </Pressable>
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
  text: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  disabled: {
    opacity: 0.5,
  },
});
