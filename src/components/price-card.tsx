import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { TasteChip } from '@/components/taste-chip';
import { PressableScale } from '@/components/ui';
import { cardSurface, type PaletteColors, Type } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import type { OffProduct } from '@/lib/open-food-facts';
import { CURRENCIES, formatMoney, parseAmount, phoneCurrency, type Price, removePrice, savePrice, usePrices, valueOf } from '@/lib/prices';

/** "What you paid": the user's own price for this product, and what it works out to per 100 g, per protein and per calories. */
export function PriceCard({ product, barcode, colors }: { product: OffProduct; barcode: string; colors: PaletteColors }) {
  const prices = usePrices();
  const [editing, setEditing] = useState(false);
  if (prices.status !== 'ready') return null;
  const saved = prices.value.prices[barcode];
  const currency = prices.value.currency ?? phoneCurrency();

  return (
    <View style={[styles.card, cardSurface(colors)]}>
      <View style={styles.titleRow}>
        <View style={[styles.icon, { backgroundColor: colors.mintSoft }]}>
          <SymbolView name={{ ios: 'tag', android: 'sell', web: 'sell' }} size={18} tintColor={colors.onMintSoft} />
        </View>
        <Text accessibilityRole="header" style={[Type.subheading, styles.flex, { color: colors.text }]}>What you paid</Text>
      </View>
      {saved && !editing ? (
        <>
          <ValueLines price={saved} product={product} colors={colors} />
          <View style={styles.actions}>
            <ActionButton label="Change price" variant="secondary" onPress={() => setEditing(true)} colors={colors} />
            <ActionButton label="Remove price" variant="secondary" onPress={() => void removePrice(barcode)} colors={colors} />
          </View>
        </>
      ) : (
        <PriceForm
          initial={saved}
          currency={saved?.currency ?? currency}
          colors={colors}
          onSave={(amount, cur) => {
            void savePrice(barcode, amount, cur);
            setEditing(false);
          }}
          onCancel={saved ? () => setEditing(false) : undefined}
        />
      )}
    </View>
  );
}

export function ValueLines({ price, product, colors }: { price: Price; product: OffProduct; colors: PaletteColors }) {
  const v = valueOf(price, product);
  const money = (n: number) => formatMoney(n, price.currency);
  return (
    <View style={styles.lines}>
      <Text style={[Type.body, { color: colors.text }]}>
        {money(price.amount)} a pack · entered {new Date(price.paidOn).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
      </Text>
      {v.per100 !== undefined ? (
        <>
          <Text style={[Type.small, { color: colors.text }]}>{money(v.per100)} per 100 {v.unit}</Text>
          {v.per10gProtein !== undefined && <Text style={[Type.small, { color: colors.text }]}>{money(v.per10gProtein)} per 10 g of protein</Text>}
          {v.per100kcal !== undefined && <Text style={[Type.small, { color: colors.text }]}>{money(v.per100kcal)} per 100 kcal</Text>}
        </>
      ) : (
        <Text style={[Type.small, { color: colors.textSecondary }]}>Pack size isn’t listed, so cost per 100 {v.unit} can’t be worked out.</Text>
      )}
      <Text style={[Type.small, { color: colors.textSecondary }]}>From the price you entered and the pack size Open Food Facts lists. Kept on this phone.</Text>
    </View>
  );
}

function PriceForm({
  initial,
  currency: start,
  colors,
  onSave,
  onCancel,
}: {
  initial?: Price;
  currency?: string;
  colors: PaletteColors;
  onSave: (amount: number, currency: string) => void;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initial ? String(initial.amount) : '');
  const [currency, setCurrency] = useState(start);
  const [picking, setPicking] = useState(!start);
  const [error, setError] = useState<string>();

  const save = () => {
    const amount = parseAmount(text);
    if (amount === undefined) return setError('Enter the price as a number, like 3.49.');
    if (!currency) return setError('Pick a currency.');
    onSave(amount, currency);
  };

  return (
    <View style={styles.lines}>
      <Text style={[Type.small, { color: colors.textSecondary }]}>Enter the price on your receipt to see cost per 100 g and per 10 g of protein.</Text>
      <View style={styles.formRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={save}
          keyboardType="decimal-pad"
          maxLength={9}
          placeholder="Price, e.g. 3.49"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={`Price you paid${currency ? `, in ${currency}` : ''}`}
          style={[styles.input, { color: colors.text, borderColor: colors.fieldLine }]}
        />
        {currency && (
          <PressableScale
            onPress={() => setPicking(!picking)}
            accessibilityRole="button"
            accessibilityLabel={`Currency ${currency}. Change`}
            hitSlop={6}
            style={styles.currency}>
            <Text style={[Type.body, { color: colors.brandText, fontWeight: '700' }]}>{currency} · change</Text>
          </PressableScale>
        )}
      </View>
      {picking && (
        <View style={styles.chips} accessibilityLabel="Currency">
          {CURRENCIES.map((c) => (
            <TasteChip
              key={c}
              label={c}
              selected={c === currency}
              onPress={() => {
                setCurrency(c);
                setPicking(false);
              }}
              colors={colors}
            />
          ))}
        </View>
      )}
      {error && (
        <Text accessibilityLiveRegion="polite" style={[Type.small, { color: colors.errorText }]}>
          {error}
        </Text>
      )}
      <View style={styles.actions}>
        <ActionButton label="Save price" variant="secondary" onPress={save} disabled={!text.trim()} colors={colors} />
        {onCancel && <ActionButton label="Cancel" variant="secondary" onPress={onCancel} colors={colors} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  lines: { gap: Spacing.two },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  input: { flex: 1, minHeight: 48, borderBottomWidth: 1.5, fontSize: 16, paddingHorizontal: 2 },
  currency: { minHeight: 44, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actions: { gap: Spacing.two },
});
