import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { TasteChip } from '@/components/taste-chip';
import { Type, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { MAX_GRAMS, MAX_SERVINGS, parsePortion, type Portion, type PortionUnit } from '@/lib/food-log';
import { PressableScale } from '@/components/ui';

const STEP: Record<PortionUnit, number> = { serving: 0.5, g: 10, ml: 25 };
const UNIT_LABEL: Record<PortionUnit, string> = { serving: 'Servings', g: 'Grams', ml: 'Millilitres' };

/**
 * Amount eaten: a unit (only those the product data supports) and a number the user can type or step.
 * Starts empty — no amount is assumed.
 */
export function PortionPicker({
  value,
  onChange,
  units,
  compact,
  colors,
}: {
  value: Portion | undefined;
  onChange: (p: Portion | undefined) => void;
  units: PortionUnit[];
  compact?: boolean;
  colors: PaletteColors;
}) {
  const [unit, setUnit] = useState<PortionUnit>(value?.unit ?? units[0]);
  const [text, setText] = useState(value ? String(value.amount) : '');
  // Follow outside changes (e.g. editing an existing log).
  useEffect(() => {
    if (value) {
      setUnit(value.unit);
      setText(String(value.amount));
    }
  }, [value?.amount, value?.unit]); // eslint-disable-line react-hooks/exhaustive-deps

  const max = unit === 'serving' ? MAX_SERVINGS : MAX_GRAMS;
  const commit = (raw: string, u = unit) => {
    setText(raw);
    const n = Number(raw.replace(',', '.'));
    onChange(raw.trim() ? parsePortion(n, u) : undefined);
  };
  const step = (dir: 1 | -1) => {
    const current = Number(text.replace(',', '.')) || 0;
    const next = Math.max(0, Math.min(max, Math.round((current + dir * STEP[unit]) * 10) / 10));
    commit(next > 0 ? String(next) : '');
  };
  const invalid = text.trim() !== '' && !parsePortion(Number(text.replace(',', '.')), unit);

  return (
    <View style={styles.wrap}>
      {units.length > 1 && (
        <View style={styles.chips} accessibilityRole="radiogroup">
          {units.map((u) => (
            <TasteChip
              key={u}
              label={UNIT_LABEL[u]}
              selected={unit === u}
              onPress={() => {
                setUnit(u);
                // A number means something different in another unit, so start again.
                commit('', u);
              }}
              colors={colors}
            />
          ))}
        </View>
      )}
      <View style={styles.row}>
        <StepButton label="−" a11y={`Less, by ${STEP[unit]}`} onPress={() => step(-1)} disabled={!text} colors={colors} />
        <TextInput
          value={text}
          onChangeText={(t) => commit(t.replace(/[^0-9.,]/g, ''))}
          placeholder="Not set"
          placeholderTextColor={colors.textSecondary}
          keyboardType="decimal-pad"
          inputMode="decimal"
          maxLength={6}
          accessibilityLabel={`Amount in ${UNIT_LABEL[unit].toLowerCase()}`}
          style={[styles.input, compact && styles.inputCompact, { color: colors.text, backgroundColor: colors.card, borderColor: invalid ? colors.errorText : colors.cardBorder }]}
        />
        <Text style={[Type.body, { color: colors.textSecondary }]}>{unit === 'serving' ? 'servings' : unit}</Text>
        <StepButton label="+" a11y={`More, by ${STEP[unit]}`} onPress={() => step(1)} colors={colors} />
      </View>
      {invalid && <Text style={[Type.small, { color: colors.errorText }]}>{`Enter a number above 0 and up to ${max}.`}</Text>}
    </View>
  );
}

function StepButton({ label, a11y, onPress, disabled, colors }: { label: string; a11y: string; onPress: () => void; disabled?: boolean; colors: PaletteColors }) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.step, { backgroundColor: colors.card, borderColor: colors.cardBorder }, disabled && { opacity: 0.4 }]}>
      <Text style={[styles.stepText, { color: colors.text }]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: { minWidth: 96, minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 18, fontWeight: '600', textAlign: 'center' },
  inputCompact: { minWidth: 72, minHeight: 44, fontSize: 16 },
  step: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 20, fontWeight: '600' },
});
