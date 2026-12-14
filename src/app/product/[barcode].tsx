import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { DataSourceCard } from '@/components/data-source-card';
import { ShoppingCard } from '@/components/shopping-card';
import { PriceCard } from '@/components/price-card';
import { ClaimsCard } from '@/components/claims-card';
import { ChangesCard } from '@/components/changes-card';
import { EmptyState, LoadingState, PressableScale } from '@/components/ui';
import { cleanText, formatNumber } from '@/components/nutrition-facts';
import { hasFeature } from '@/lib/features';
import { ProductImage } from '@/components/product-image';
import {
  DietCard,
  HealthierMatchesSection,
  NutritionFactsSection,
  ScannedProductRating,
  useAlternatives,
} from '@/components/product-insights';
import { TASTES, TasteChip, type Taste } from '@/components/taste-chip';
import { cardSurface, usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { LookupError, lookupProduct, type LookupErrorKind, type OffProduct } from '@/lib/open-food-facts';
import { markScanFound, markScanLookupFailed, markScanNotFound } from '@/lib/scan-history';
import { tasteProfile } from '@/lib/taste-match';
import { foodKind, productPhotoUrl } from '@/lib/product-photo';
import { notesFor, toggleTasteNote, useTasteState } from '@/lib/taste-store';
import { imageLookupFor } from '@/lib/food-image-store';

type ScreenState =
  | { status: 'loading' }
  | { status: 'found'; product: OffProduct }
  | { status: 'not_found' }
  | { status: 'error'; kind: LookupErrorKind };

export default function ProductScreen() {
  const router = useRouter();
  const colors = usePalette();
  const params = useLocalSearchParams<{ barcode: string; scanId?: string }>();
  const barcode = String(Array.isArray(params.barcode) ? params.barcode[0] : (params.barcode ?? ''));
  // Present only when this screen was opened for a saved scan; then the result is saved to history.
  const scanId = typeof params.scanId === 'string' && params.scanId ? params.scanId : undefined;

  const [state, setState] = useState<ScreenState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

    lookupProduct(barcode, controller.signal)
      .then((result) => {
        if (scanId) {
          if (result.kind === 'found') markScanFound(scanId, result.product);
          else markScanNotFound(scanId);
        }
        if (controller.signal.aborted) return;
        setState(result.kind === 'found' ? { status: 'found', product: result.product } : { status: 'not_found' });
      })
      .catch((error) => {
        if (scanId) markScanLookupFailed(scanId);
        if (controller.signal.aborted) return;
        setState({ status: 'error', kind: error instanceof LookupError ? error.kind : 'server' });
      });

    return () => controller.abort();
  }, [barcode, scanId, attempt]);

  const close = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      // `/` is Home (`(tabs)/index`); the typed-routes generator lists it only as `/index`.
      router.replace('/' as Href);
    }
  }, [router]);

  const scanAgain = useCallback(() => router.replace('/scan'), [router]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const openProduct = useCallback(
    (code: string) => router.push({ pathname: '/product/[barcode]', params: { barcode: code } }),
    [router]
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
        <View style={styles.topBar}>
          <PressableScale
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close"
            accessibilityHint="Goes back to the previous screen"
            hitSlop={8}
            style={[
              styles.closeButton,
              { backgroundColor: colors.chip, borderColor: colors.cardBorder },
            ]}>
            <SymbolView
              name={{ ios: 'xmark', android: 'close', web: 'close' }}
              size={18}
              weight="bold"
              tintColor={colors.text}
            />
          </PressableScale>
          <Text accessibilityRole="header" style={[styles.topTitle, { color: colors.text }]}>
            Scan results
          </Text>
          <View style={styles.topSpacer} />
        </View>

        {state.status === 'loading' && (
          <LoadingState label={`Looking up barcode ${barcode}…`} colors={colors} />
        )}

        {state.status === 'not_found' && (
          <EmptyState
            icon={{ ios: 'magnifyingglass', android: 'search_off', web: 'search_off' }}
            title="Product not found"
            body={`We couldn’t find barcode ${barcode} in Open Food Facts yet. Try scanning again, or search for the food by name.`}
            colors={colors}>
            <ActionButton label="Scan again" variant="primary" onPress={scanAgain} colors={colors} />
            <ActionButton label="Search by name" variant="secondary" onPress={() => router.replace('/search' as Href)} colors={colors} />
          </EmptyState>
        )}

        {state.status === 'error' && (
          <EmptyState
            icon={{ ios: 'exclamationmark.triangle', android: 'error', web: 'error' }}
            tone="error"
            title={errorTitle(state.kind)}
            body={`${errorBody(state.kind)} (Barcode ${barcode})`}
            colors={colors}>
            <ActionButton label="Try again" variant="primary" onPress={retry} colors={colors} />
            <ActionButton label="Scan again" variant="secondary" onPress={scanAgain} colors={colors} />
          </EmptyState>
        )}

        {state.status === 'found' && (
          <ProductResults
            product={state.product}
            barcode={barcode}
            colors={colors}
            onScanAgain={scanAgain}
            onOpenProduct={openProduct}
            scanId={scanId}
          />
        )}
      </SafeAreaView>
    </View>
  );
}

function errorTitle(kind: LookupErrorKind) {
  switch (kind) {
    case 'offline':
      return 'No connection';
    case 'timeout':
      return 'This is taking too long';
    case 'rate_limited':
      return 'Too many lookups';
    default:
      return 'Something went wrong';
  }
}

function errorBody(kind: LookupErrorKind) {
  switch (kind) {
    case 'offline':
      return 'We couldn’t reach Open Food Facts. Check your internet connection and try again.';
    case 'timeout':
      return 'Open Food Facts didn’t answer in time. Check your connection and try again.';
    case 'rate_limited':
      return 'Open Food Facts is busy or has had a lot of lookups from this device. Wait a minute, then try again.';
    default:
      return 'Open Food Facts sent an unexpected response. Please try again in a moment.';
  }
}

// ---------- Results, in order: product → taste alternatives → nutrition facts ----------

function ProductResults({
  product,
  barcode,
  colors,
  onScanAgain,
  onOpenProduct,
  scanId,
}: {
  product: OffProduct;
  barcode: string;
  colors: PaletteColors;
  onScanAgain: () => void;
  onOpenProduct: (code: string) => void;
  scanId?: string;
}) {
  const fromScan = !!scanId;
  const alternatives = useAlternatives(product, barcode);
  const router = useRouter();

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      {/* 1. Scanned product, then its own rating (kept separate from the alternatives' ratings) */}
      <View style={styles.scannedGroup}>
        <ScannedProductCard product={product} barcode={barcode} colors={colors} />
        {/* Allergy and diet warnings stay right under the product, before anything else */}
        <DietCard product={product} colors={colors} onEdit={() => router.push('/preferences' as Href)} />
        {hasFeature('foodLogging') && (
          <ActionButton
            label="Log food"
            variant="primary"
            accessibilityHint="Choose the amount and time, then save it to your food diary"
            onPress={() => router.push({ pathname: '/log-food', params: { barcode } })}
            colors={colors}
          />
        )}
        <ShoppingCard product={product} barcode={barcode} fromScan={fromScan} alternatives={alternatives} colors={colors} />
        <ScannedProductRating product={product} score={alternatives.ownScore} colors={colors} />
        <ChangesCard product={product} barcode={barcode} scanId={scanId} colors={colors} />
        <ClaimsCard product={product} colors={colors} />
        <PriceCard product={product} barcode={barcode} colors={colors} />
        <ActionButton
          label="Compare with another product"
          variant="secondary"
          accessibilityHint="Opens a side-by-side comparison with this product as A"
          onPress={() => router.push({ pathname: '/compare', params: { a: barcode } })}
          colors={colors}
        />
        <DataSourceCard product={product} barcode={barcode} colors={colors} />
      </View>

      {/* 2. Taste alternatives, with a separate health comparison (and the user's taste notes, which feed the matching) */}
      <HealthierMatchesSection
        product={product}
        barcode={barcode}
        colors={colors}
        alternatives={alternatives}
        onOpenProduct={onOpenProduct}
        tasteNotes={<TasteNotesCard product={product} barcode={barcode} colors={colors} />}
      />

      {/* 4. Nutrition facts: scanned product + each recommended alternative */}
      <NutritionFactsSection product={product} colors={colors} alternatives={alternatives} />

      {/* Disclaimer + attribution */}
      <View style={[styles.noticeCard, { backgroundColor: colors.chip, borderColor: colors.cardBorder }]}>
        <SymbolView
          name={{ ios: 'info.circle', android: 'info', web: 'info' }}
          size={20}
          tintColor={colors.text}
        />
        <Text style={[styles.bodyText, styles.flexShrink, { color: colors.text }]}>
          Product information comes from Open Food Facts, a free database built by volunteers. It may be
          incomplete or out of date — always check the package for current ingredients and allergy
          information.
        </Text>
      </View>

      <View style={styles.footerActions}>
        <ActionButton label="Scan another food" variant="primary" onPress={onScanAgain} colors={colors} />
      </View>
    </ScrollView>
  );
}

function ScannedProductCard({
  product,
  barcode,
  colors,
}: {
  product: OffProduct;
  barcode: string;
  colors: PaletteColors;
}) {
  const name = cleanText(product.product_name) ?? cleanText(product.product_name_en);
  const brand = cleanText(product.brands);
  const quantity = cleanText(product.quantity);

  return (
    <View style={[styles.card, styles.productCard, cardSurface(colors)]}>
      <ProductImage
        url={productPhotoUrl(product, 'large')}
        kind={foodKind(product)}
        lookup={imageLookupFor(product)}
        name={name}
        size="large"
        style={styles.photoFrame}
        background={colors.chip}
        tint={colors.textSecondary}
      />
      <View style={styles.productText}>
        <Text style={[styles.eyebrow, { color: colors.textSecondary }]}>Scanned product</Text>
        <Text accessibilityRole="header" style={[styles.productName, { color: colors.text }]}>
          {name ?? 'Name not listed'}
        </Text>
        {brand && <Text style={[styles.productBrand, { color: colors.textSecondary }]}>{brand}</Text>}
        <View style={styles.metaRow}>
          {quantity && <MetaPill colors={colors} text={quantity} />}
          <MetaPill colors={colors} text={`Barcode ${barcode}`} />
        </View>
      </View>
    </View>
  );
}

// ---------- Taste notes (used for matching) ----------

function TasteNotesCard({
  product,
  barcode,
  colors,
}: {
  product: OffProduct;
  barcode: string;
  colors: PaletteColors;
}) {
  const profile = tasteProfile(product);
  const fromData = profile.traits.map((t) => ({
    label: t.label,
    source: t.stated ? t.sources.join(' · ') : `${t.sources.join(' · ')} (inferred)`,
  }));
  if (profile.saltiness)
    fromData.push({
      label: `Saltiness: ${profile.saltiness.level}`,
      source: `Salt ${formatNumber(profile.saltiness.grams)} g per 100 g`,
    });
  if (profile.sweetness)
    fromData.push({
      label: `Sweetness: ${profile.sweetness.level}`,
      source: `Sugars ${formatNumber(profile.sweetness.grams)} g per 100 g`,
    });
  const notes = notesFor(useTasteState(), barcode);
  const toggle = (taste: Taste) => toggleTasteNote(barcode, taste);

  return (
    <View style={[styles.card, styles.tasteCard, cardSurface(colors)]}>
      <Text style={[styles.subheading, { color: colors.text }]}>Taste of the scanned product</Text>
      {fromData.length > 0 ? (
        <View style={styles.tasteBlock}>
          <Text style={[styles.smallMuted, { color: colors.textSecondary }]}>From the product data:</Text>
          {fromData.map(({ label, source }) => (
            <View key={label} style={styles.tasteFactRow}>
              <View style={[styles.factPill, { backgroundColor: colors.mintSoft }]}>
                <Text style={[styles.factPillText, { color: colors.onMintSoft }]}>{label}</Text>
              </View>
              <Text style={[styles.smallMuted, styles.flexShrink, { color: colors.textSecondary }]}>
                {source}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.bodyText, { color: colors.textSecondary }]}>Taste details aren’t available yet.</Text>
      )}

      <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

      <View style={styles.tasteBlock}>
        <Text style={[styles.subheading, { color: colors.text }]}>Your notes</Text>
        <Text style={[styles.smallMuted, { color: colors.textSecondary }]}>
          How does it taste to you? These are your own notes, not product data. They update the taste
          matches above.
        </Text>
        <View style={styles.chipRow}>
          {TASTES.map((taste) => (
            <TasteChip
              key={taste}
              label={taste}
              selected={notes.includes(taste)}
              onPress={() => toggle(taste)}
              colors={colors}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

// ---------- Small building blocks ----------

function MetaPill({ colors, text }: { colors: PaletteColors; text: string }) {
  return (
    <View style={[styles.metaPill, { backgroundColor: colors.chip }]}>
      <Text style={[styles.metaPillText, { color: colors.chipText }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  topSpacer: {
    width: 44,
  },
  scrollContent: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.six,
    gap: Spacing.five,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  scannedGroup: {
    gap: Spacing.three,
  },
  productCard: {
    padding: 0,
    overflow: 'hidden',
    gap: 0,
  },
  photoFrame: {
    width: '100%',
    height: 280,
  },
  productText: {
    padding: Spacing.four,
    gap: Spacing.one + 2,
  },
  eyebrow: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  productName: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
  },
  productBrand: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  metaPill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
  },
  metaPillText: {
    fontSize: 14,
    fontWeight: '600',
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 22,
  },
  smallMuted: {
    fontSize: 14,
    lineHeight: 20,
  },
  flexShrink: {
    flexShrink: 1,
  },
  tasteCard: {
    gap: Spacing.three,
  },
  tasteBlock: {
    gap: Spacing.two,
  },
  subheading: {
    fontSize: 17,
    fontWeight: '600',
  },
  tasteFactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  factPill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
  },
  factPillText: {
    fontSize: 15,
    fontWeight: '600',
  },
  divider: {
    height: 1,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two + 2,
    marginTop: Spacing.one,
  },
  noticeCard: {
    flexDirection: 'row',
    gap: Spacing.three,
    padding: Spacing.three + 2,
    borderRadius: 20,
    borderWidth: 1,
  },
  footerActions: {
    flexDirection: 'row',
  },
});
