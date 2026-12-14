import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text } from 'react-native';

import type { PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { PressableScale } from '@/components/ui';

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
    <PressableScale
      onPress={onPress}
      haptic="select"
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      hitSlop={4}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.mintSoft, borderColor: colors.primary }
          : { backgroundColor: colors.chip, borderColor: colors.cardBorder },
      ]}>
      {selected && (
        <SymbolView
          name={{ ios: 'checkmark', android: 'check', web: 'check' }}
          size={14}
          weight="bold"
          tintColor={colors.onMintSoft}
        />
      )}
      <Text style={[styles.chipText, { color: selected ? colors.onMintSoft : colors.chipText }]}>
        {label}
      </Text>
    </PressableScale>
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
});
