import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { cleanText } from '@/components/nutrition-facts';
import type { Alternatives } from '@/components/product-insights';
import { cardSurface, type PaletteColors, Type } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import type { OffProduct } from '@/lib/open-food-facts';
import { addItem, openItemFor, removeItem, setDone, tickScanned, useShoppingList } from '@/lib/shopping-list';

/**
 * Shopping list on a product page: "Add to list", or, when this product was scanned and is on the list,
 * it's ticked off with an Undo. If the page's best taste match is close and scores clearly higher,
 * it offers to put that on the list instead (from the alternatives already loaded: no extra requests).
 */
export function ShoppingCard({
  product,
  barcode,
  fromScan,
  alternatives,
  colors,
}: {
  product: OffProduct;
  barcode: string;
  fromScan: boolean;
  alternatives: Alternatives;
  colors: PaletteColors;
}) {
  const list = useShoppingList();
  const [tickedId, setTickedId] = useState<string>();
  const [note, setNote] = useState<string>();
  const ticked = useRef<string | null>(null);
  const name = cleanText(product.product_name) ?? cleanText(product.product_name_en) ?? `Barcode ${barcode}`;

  useEffect(() => {
    if (!fromScan || ticked.current === barcode) return;
    ticked.current = barcode;
    void tickScanned(barcode).then((id) => id && setTickedId(id));
  }, [barcode, fromScan]);

  if (list.status !== 'ready') return null;
  const open = openItemFor(list.value, barcode);
  const swap = alternatives.ranked.find((a) => a.match.level === 'close' && a.health.kind === 'healthier' && a.product.code);
  const swapName = swap && (cleanText(swap.product.product_name) ?? cleanText(swap.product.product_name_en));

  const undo = () => {
    if (tickedId) void setDone(tickedId, false);
    setTickedId(undefined);
    setNote('Back on your list.');
  };
  const putSwap = () => {
    if (!swap?.product.code || !swapName) return;
    if (tickedId) void removeItem(tickedId);
    setTickedId(undefined);
    void addItem(swapName, swap.product.code);
    setNote(`${swapName} is on your list instead.`);
  };

  return (
    <View style={[styles.card, cardSurface(colors)]} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: colors.mintSoft }]}>
          <SymbolView name={{ ios: 'checklist', android: 'checklist', web: 'checklist' }} size={18} tintColor={colors.onMintSoft} />
        </View>
        <Text style={[Type.body, styles.flex, { color: colors.text }]}>
          {tickedId ? 'On your list: ticked off' : open ? 'On your shopping list' : note ?? 'Shopping list'}
        </Text>
      </View>
      {tickedId && swap && swapName && (
        <Text style={[Type.small, { color: colors.textSecondary }]}>
          {swapName} is a close taste match with a higher Macroyum score ({swap.health.kind === 'healthier' ? `${swap.health.alt} vs ${swap.health.own}` : ''}).
        </Text>
      )}
      <View style={styles.actions}>
        {tickedId ? (
          <>
            <ActionButton label="Undo" variant="secondary" onPress={undo} colors={colors} accessibilityHint="Puts it back on your list, not ticked" />
            {swap && swapName && <ActionButton label="Put the match on my list instead" variant="secondary" onPress={putSwap} colors={colors} />}
          </>
        ) : open ? (
          <ActionButton label="Tick off" variant="secondary" onPress={() => void setDone(open.id, true)} colors={colors} />
        ) : (
          <ActionButton
            label="Add to list"
            variant="secondary"
            onPress={() => {
              void addItem(name, barcode);
              setNote(undefined);
            }}
            colors={colors}
            accessibilityHint="Adds this product to your shopping list. Scanning it later ticks it off."
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  actions: { gap: Spacing.two },
});
