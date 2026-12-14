import { SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { cardSurface, type PaletteColors, Type } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { checkClaims, type ClaimResult } from '@/lib/claims';
import type { OffProduct } from '@/lib/open-food-facts';

const STATUS: Record<ClaimResult['status'], { label: string; icon: { ios: string; android: string; web: string } }> = {
  meets: { label: 'Meets the FDA rule', icon: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' } },
  does_not_meet: { label: 'Listed values don’t meet the FDA rule', icon: { ios: 'info.circle', android: 'info', web: 'info' } },
  cannot_confirm: { label: 'Can’t confirm', icon: { ios: 'questionmark.circle', android: 'help', web: 'help' } },
};

/** "Claims on the pack": each nutrition claim Open Food Facts lists, checked against the US FDA definition. Hidden when there are none. */
export function ClaimsCard({ product, colors }: { product: OffProduct; colors: PaletteColors }) {
  const results = useMemo(() => checkClaims(product), [product]);
  if (results.length === 0) return null;
  return (
    <View style={[styles.card, cardSurface(colors)]}>
      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>Claims on the pack</Text>
      {results.map((r) => {
        const st = STATUS[r.status];
        return (
          <View key={r.tag} style={styles.item} accessible accessibilityLabel={`${r.claim}. ${st.label}. ${r.detail} Source: ${r.source}.`}>
            <SymbolView name={st.icon as never} size={20} tintColor={r.status === 'meets' ? colors.brandText : colors.textSecondary} />
            <View style={styles.flex}>
              <Text style={[Type.body, { color: colors.text, fontWeight: '700' }]}>“{r.claim}”</Text>
              <Text style={[Type.small, { color: r.status === 'meets' ? colors.brandText : colors.text, fontWeight: '600' }]}>{st.label}</Text>
              <Text style={[Type.small, { color: colors.textSecondary }]}>{r.detail}</Text>
              <Text style={[Type.small, { color: colors.textSecondary }]}>{r.source}</Text>
            </View>
          </View>
        );
      })}
      <Text style={[Type.small, { color: colors.textSecondary }]}>
        Checked against US FDA definitions using the pack’s listed serving. The FDA uses its own standard serving for each
        type of food, which can differ, and this data may come from an older or non-US label. A check, not a verdict.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 1, padding: Spacing.three, gap: Spacing.three },
  item: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  flex: { flex: 1, gap: 2 },
});
