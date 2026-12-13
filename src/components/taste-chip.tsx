import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text } from 'react-native';

import type { PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';

export const TASTES = ['Sweet', 'Salty', 'Crunchy', 'Creamy', 'Spicy'] as const;
export type Taste = (typeof TASTES)[number];

export function TasteChip({
  label,
  selected,
  onPress,
  colors,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  colors: PaletteColors;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        selected
          ? { backgroundColor: colors.primary, borderColor: colors.primary }
          : { backgroundColor: colors.chip, borderColor: colors.cardBorder },
        pressed && styles.pressed,
      ]}>
      {selected && (
        <SymbolView
          name={{ ios: 'checkmark', android: 'check', web: 'check' }}
          size={14}
          weight="bold"
          tintColor={colors.onPrimary}
        />
      )}
      <Text style={[styles.chipText, { color: selected ? colors.onPrimary : colors.chipText }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: Spacing.three + 2,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  chipText: {
    fontSize: 16,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
});
