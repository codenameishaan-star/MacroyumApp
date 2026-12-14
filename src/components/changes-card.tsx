import { SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { cardSurface, type PaletteColors, Type } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import type { OffProduct } from '@/lib/open-food-facts';
import { factChanges, factsOf } from '@/lib/product-changes';
import { useScanHistory } from '@/lib/scan-history';

/** "Changed since your scan on …": shown only when your earlier scan of this barcode saved different listed data. */
export function ChangesCard({ product, barcode, scanId, colors }: { product: OffProduct; barcode: string; scanId?: string; colors: PaletteColors }) {
  const history = useScanHistory();
  const earlier = history.records.find((r) => r.barcode === barcode && r.id !== scanId && r.status === 'found' && r.facts);
  const changes = useMemo(() => (earlier ? factChanges(earlier.facts, factsOf(product)) : []), [earlier, product]);
  if (!earlier || changes.length === 0) return null;
  const date = new Date(earlier.scannedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <View style={[styles.card, cardSurface(colors)]}>
      <View style={styles.titleRow}>
        <View style={[styles.icon, { backgroundColor: colors.mintSoft }]}>
          <SymbolView name={{ ios: 'arrow.triangle.2.circlepath', android: 'sync_alt', web: 'sync_alt' }} size={18} tintColor={colors.onMintSoft} />
        </View>
        <Text accessibilityRole="header" style={[Type.subheading, styles.flex, { color: colors.text }]}>Changed since your scan on {date}</Text>
      </View>
      {changes.map((c) => (
        <Text key={c.text} style={[Type.small, { color: colors.text }]}>• {c.text}</Text>
      ))}
      <Text style={[Type.small, { color: colors.textSecondary }]}>
        Open Food Facts data for this product changed: the recipe may have changed, or someone corrected the data.
        Check the package you have.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
