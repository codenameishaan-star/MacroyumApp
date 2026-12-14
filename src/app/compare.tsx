import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { cleanText } from '@/components/nutrition-facts';
import { ProductImage } from '@/components/product-image';
import { Card, ListRow, LoadingState, PressableScale, ScreenHeader, SectionHeading } from '@/components/ui';
import { type PaletteColors, Type, usePalette } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { compareRows } from '@/lib/compare';
import { imageLookupFor } from '@/lib/food-image-store';
import { isValidBarcode, LookupError, lookupProduct, type OffProduct } from '@/lib/open-food-facts';
import { formatMoney, usePrices, valueOf } from '@/lib/prices';
import { foodKind, productPhotoUrl } from '@/lib/product-photo';
import { useScanHistory } from '@/lib/scan-history';

type Slot = 'a' | 'b';
type Loaded = { status: 'empty' } | { status: 'loading' } | { status: 'error'; text: string } | { status: 'ready'; product: OffProduct };

const nameOf = (p: OffProduct) => cleanText(p.product_name) ?? cleanText(p.product_name_en) ?? `Barcode ${p.code}`;

/** Two products side by side: score, nutrients per 100 g/ml, allergens, taste words and your prices. */
export default function CompareScreen() {
  const router = useRouter();
  const colors = usePalette();
  const params = useLocalSearchParams<{ a?: string; b?: string }>();
  const codes = { a: valid(params.a), b: valid(params.b) };
  const a = useProduct(codes.a);
  const b = useProduct(codes.b);
  const [picking, setPicking] = useState<Slot | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));
  const setSlot = (slot: Slot, code: string) => {
    setPicking(null);
    router.setParams(slot === 'a' ? { a: code } : { b: code });
  };

  const both = a.status === 'ready' && b.status === 'ready' ? ([a.product, b.product] as const) : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="Compare" subtitle="Two products side by side, from their listed data" onBack={back} colors={colors} />

        <View style={styles.slots}>
          {(['a', 'b'] as const).map((slot) => (
            <SlotCard
              key={slot}
              slot={slot}
              state={slot === 'a' ? a : b}
              colors={colors}
              onPick={() => setPicking(slot)}
            />
          ))}
        </View>

        {picking && (
          <Picker
            colors={colors}
            exclude={[codes.a, codes.b]}
            onPick={(code) => setSlot(picking, code)}
            onScan={() => router.push({ pathname: '/scan', params: { then: 'compare', slot: picking, other: (picking === 'a' ? codes.b : codes.a) ?? '' } })}
            onCancel={() => setPicking(null)}
          />
        )}

        {both && <Table a={both[0]} b={both[1]} colors={colors} />}
        <Text style={[Type.small, { color: colors.textSecondary }]}>
          From Open Food Facts, which can be incomplete or out of date. A dot marks the side that’s better on that row only
          when both values are listed; it isn’t a judgement on either food. Always check the package.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function valid(v: unknown): string | undefined {
  return typeof v === 'string' && isValidBarcode(v) ? v : undefined;
}

function useProduct(code: string | undefined): Loaded {
  const [state, setState] = useState<Loaded>({ status: 'empty' });
  useEffect(() => {
    if (!code) return setState({ status: 'empty' });
    const controller = new AbortController();
    setState({ status: 'loading' });
    lookupProduct(code, controller.signal)
      .then((r) => !controller.signal.aborted && setState(r.kind === 'found' ? { status: 'ready', product: r.product } : { status: 'error', text: 'Not in Open Food Facts' }))
      .catch((e) => !controller.signal.aborted && setState({ status: 'error', text: e instanceof LookupError && e.kind === 'offline' ? 'No connection' : 'Couldn’t load' }));
    return () => controller.abort();
  }, [code]);
  return state;
}

function SlotCard({ slot, state, colors, onPick }: { slot: Slot; state: Loaded; colors: PaletteColors; onPick: () => void }) {
  const label = slot === 'a' ? 'Product A' : 'Product B';
  if (state.status === 'ready') {
    const p = state.product;
    return (
      <Card colors={colors} style={styles.slot}>
        <Text style={[Type.label, { color: colors.brandText }]}>{label}</Text>
        <ProductImage url={productPhotoUrl(p, 'small')} kind={foodKind(p)} lookup={imageLookupFor(p)} name={nameOf(p)} size="small" style={styles.image} background={colors.chip} tint={colors.textSecondary} />
        <Text style={[Type.subheading, { color: colors.text }]} numberOfLines={3}>{nameOf(p)}</Text>
        <PressableScale onPress={onPick} accessibilityRole="button" accessibilityLabel={`Change ${label}`} hitSlop={6} style={styles.link}>
          <Text style={[Type.small, { color: colors.brandText, fontWeight: '700' }]}>Change</Text>
        </PressableScale>
      </Card>
    );
  }
  return (
    <Card colors={colors} style={styles.slot}>
      <Text style={[Type.label, { color: colors.brandText }]}>{label}</Text>
      {state.status === 'loading' && <Text style={[Type.small, { color: colors.textSecondary }]}>Loading…</Text>}
      {state.status === 'error' && <Text style={[Type.small, { color: colors.errorText }]}>{state.text}</Text>}
      <ActionButton label={state.status === 'empty' ? 'Choose' : 'Choose another'} variant="secondary" onPress={onPick} colors={colors} />
    </Card>
  );
}

function Picker({ colors, exclude, onPick, onScan, onCancel }: { colors: PaletteColors; exclude: (string | undefined)[]; onPick: (code: string) => void; onScan: () => void; onCancel: () => void }) {
  const history = useScanHistory();
  const recent = useMemo(() => {
    const seen = new Set<string>();
    return history.records.filter((r) => r.status === 'found' && !exclude.includes(r.barcode) && !seen.has(r.barcode) && seen.add(r.barcode)).slice(0, 10);
  }, [history.records, exclude]);
  return (
    <View style={styles.picker}>
      <SectionHeading title="Choose a product" colors={colors} />
      <ActionButton label="Scan a product" variant="primary" onPress={onScan} colors={colors} />
      {history.status === 'loading' && <LoadingState label="Loading saved scans…" colors={colors} />}
      {recent.length > 0 ? (
        <Card colors={colors} style={styles.list}>
          {recent.map((r) => (
            <ListRow
              key={r.id}
              icon={{ ios: 'clock.arrow.circlepath', android: 'history', web: 'history' }}
              title={r.name ?? `Barcode ${r.barcode}`}
              detail={r.brand}
              hint="Puts this product in the comparison"
              onPress={() => onPick(r.barcode)}
              colors={colors}
            />
          ))}
        </Card>
      ) : (
        history.status === 'ready' && <Text style={[Type.small, { color: colors.textSecondary }]}>Products you scan show here to pick from.</Text>
      )}
      <ActionButton label="Cancel" variant="secondary" onPress={onCancel} colors={colors} />
    </View>
  );
}

function Table({ a, b, colors }: { a: OffProduct; b: OffProduct; colors: PaletteColors }) {
  const prices = usePrices().value.prices;
  const rows = useMemo(() => compareRows(a, b), [a, b]);
  const priceText = (p: OffProduct) => {
    const price = p.code ? prices[p.code] : undefined;
    if (!price) return 'not entered';
    const v = valueOf(price, p);
    return v.per100 === undefined ? `${formatMoney(price.amount, price.currency)} a pack` : `${formatMoney(v.per100, price.currency)} per 100 ${v.unit}`;
  };
  const all = [...rows, { label: 'Your price', a: priceText(a), b: priceText(b) } as (typeof rows)[number]];
  return (
    <Card colors={colors} style={styles.table}>
      <View style={styles.headRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text style={[Type.label, styles.cell, { color: colors.textSecondary }]}>A</Text>
        <Text style={[Type.label, styles.cell, { color: colors.textSecondary }]}>B</Text>
      </View>
      {all.map((r) => (
        <View
          key={r.label}
          style={[styles.row, { borderTopColor: colors.cardBorder }]}
          accessible
          accessibilityLabel={`${r.label}. A: ${r.a}. B: ${r.b}.${r.better ? ` ${r.better.toUpperCase()} has ${r.why ?? 'the better value'}.` : ''}${!r.better && r.why ? ` ${r.why}.` : ''}`}>
          <Text style={[Type.small, { color: colors.textSecondary, fontWeight: '600' }]}>{r.label}</Text>
          <View style={styles.values}>
            {(['a', 'b'] as const).map((side) => (
              <View key={side} style={[styles.cell, styles.valueCell]}>
                {r.better === side && <View style={[styles.dot, { backgroundColor: colors.primary }]} />}
                <Text style={[Type.body, styles.flex, { color: colors.text, fontWeight: r.better === side ? '700' : '400' }]}>{r[side]}</Text>
              </View>
            ))}
          </View>
          {r.why && !r.better && <Text style={[Type.small, { color: colors.textSecondary }]}>{r.why}</Text>}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six },
  slots: { flexDirection: 'row', gap: Spacing.three },
  slot: { flex: 1, gap: Spacing.two, padding: Spacing.three },
  image: { width: 64, height: 64, borderRadius: 14 },
  link: { minHeight: 44, justifyContent: 'center' },
  picker: { gap: Spacing.three },
  list: { padding: Spacing.one, gap: 0 },
  table: { padding: Spacing.three, gap: 0 },
  headRow: { flexDirection: 'row', gap: Spacing.three, paddingBottom: Spacing.two },
  row: { borderTopWidth: 1, paddingVertical: Spacing.two, gap: 4 },
  values: { flexDirection: 'row', gap: Spacing.three },
  cell: { flex: 1 },
  valueCell: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
