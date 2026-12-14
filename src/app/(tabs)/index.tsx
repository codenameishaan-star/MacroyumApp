import { type Href, useRouter } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { routeForScan, SwipeableScanRow, type ScanRowColors } from '@/components/scan-history-row';
import { TASTES, type Taste } from '@/components/taste-chip';
import { BrandMark, Card, EmptyState, ListRow, PressableScale, SectionHeading, Skeleton } from '@/components/ui';
import { Radius, Type, usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { markWelcomeSeen, useAppPrefs } from '@/lib/app-prefs';
import { useAuth } from '@/lib/auth';
import { reloadHistory, useScanHistory } from '@/lib/scan-history';
import { useShoppingList } from '@/lib/shopping-list';
import { toggleTastePreference, useTasteState } from '@/lib/taste-store';
import { enter as enterAt } from '@/lib/motion';
import { useFoodLog } from '@/lib/food-log';
import { dayKey } from '@/lib/nutrition-summary';

const HOME_SCAN_COUNT = 3;

const TASTE_ICON: Record<Taste, SymbolViewProps['name']> = {
  Sweet: { ios: 'drop.fill', android: 'water_drop', web: 'water_drop' },
  Salty: { ios: 'sparkle', android: 'auto_awesome', web: 'auto_awesome' },
  Crunchy: { ios: 'waveform', android: 'graphic_eq', web: 'graphic_eq' },
  Creamy: { ios: 'cloud.fill', android: 'cloud', web: 'cloud' },
  Spicy: { ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' },
};

/** Short fade-and-rise for each block; off when the phone asks for reduced motion. */
const enter = (i: number) => enterAt(i);

type Tile = { title: string; line: string; icon: SymbolViewProps['name']; hint: string; onPress: () => void };

/** Home tab: brand line, search first, a grid of shortcuts, then today, recent scans and taste picks. */
export default function HomeScreen() {
  const router = useRouter();
  const c = usePalette();
  const { preferences } = useTasteState();
  const history = useScanHistory();
  const latest = history.records.slice(0, HOME_SCAN_COUNT);
  const auth = useAuth();
  const appPrefs = useAppPrefs();
  const welcomeShown = useRef(false);
  const [query, setQuery] = useState('');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const flavorsY = useRef(0);
  const openItems = useShoppingList().value.items.filter((i) => !i.done).length;

  // First launch, signed out: show the welcome screen once.
  useEffect(() => {
    if (appPrefs.status !== 'ready' || appPrefs.prefs.welcomeSeen) return;
    if (auth.status === 'signed_in') {
      void markWelcomeSeen();
    } else if (auth.status === 'signed_out' && !welcomeShown.current) {
      welcomeShown.current = true;
      router.push('/welcome' as Href);
    }
  }, [appPrefs, auth.status, router]);

  const search = () => {
    const q = query.trim();
    router.push((q ? { pathname: '/search', params: { q } } : '/search') as Href);
  };
  const openScanner = () => router.push('/scan');
  const tiles: Tile[] = [
    { title: 'Scan barcode', line: 'Read a food’s barcode', icon: { ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' }, hint: 'Opens the camera to scan a food barcode', onPress: openScanner },
    { title: 'Search foods', line: 'Look up any food', icon: { ios: 'magnifyingglass', android: 'search', web: 'search' }, hint: 'Opens food search', onPress: () => router.push('/search') },
    { title: 'Log food', line: 'Add what you ate', icon: { ios: 'plus', android: 'add', web: 'add' }, hint: 'Find a food to add to your food diary', onPress: () => router.push({ pathname: '/search', params: { mode: 'log' } } as Href) },
    { title: 'Shopping list', line: openItems ? `${openItems} to get` : 'Ticks off as you scan', icon: { ios: 'checklist', android: 'checklist', web: 'checklist' }, hint: 'Opens your shopping list', onPress: () => router.push('/shopping-list' as Href) },
    { title: 'Compare', line: 'Two foods side by side', icon: { ios: 'rectangle.split.2x1', android: 'compare', web: 'compare' }, hint: 'Opens a side-by-side comparison of two products', onPress: () => router.push('/compare' as Href) },
    { title: 'Flavors you love', line: 'Tastes for better matches', icon: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' }, hint: 'Scrolls to your taste picks below', onPress: () => scrollRef.current?.scrollTo({ y: flavorsY.current - Spacing.three, animated: true }) },
  ];
  const rowColors: ScanRowColors = {
    surface: c.card,
    border: c.cardBorder,
    text: c.text,
    muted: c.textSecondary,
    placeholder: c.chip,
    icon: c.brandText,
    pill: c.chip,
    pillText: c.chipText,
    shadow: c.shadowSoft,
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: c.background }]}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Brand */}
        <Animated.View entering={enter(0)} style={styles.brandRow}>
          <BrandMark size={28} colors={c} />
          <Text style={[styles.wordmark, { color: c.brandText }]}>Macroyum</Text>
        </Animated.View>

        {/* Welcome + search first */}
        <Animated.View entering={enter(1)} style={styles.hero}>
          <Text accessibilityRole="header" style={[Type.title, styles.center, { color: c.text }]}>
            Food you’ll love,{'\n'}with better balance.
          </Text>
          <Text style={[Type.body, styles.center, { color: c.textSecondary }]}>
            Look up any food to see its nutrition score and similar picks that taste alike.
          </Text>

          <View style={[styles.searchField, { backgroundColor: c.card, borderColor: c.cardBorder, boxShadow: `0 6px 20px ${c.shadowSoft}` }]}>
            <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={20} tintColor={c.brandText} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={search}
              placeholder="Search foods or products"
              placeholderTextColor={c.textSecondary}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Search foods or products"
              accessibilityHint="Type a food or brand, then press search"
              style={[styles.searchInput, { color: c.text }]}
            />
            <PressableScale
              onPress={search}
              haptic="tap"
              scaleTo={0.9}
              accessibilityRole="button"
              accessibilityLabel="Search"
              hitSlop={6}
              style={[styles.searchGo, { backgroundColor: c.primary }]}>
              <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} size={16} weight="semibold" tintColor={c.onPrimary} />
            </PressableScale>
          </View>

        </Animated.View>

        {/* Shortcuts */}
        <View style={styles.grid}>
          {tiles.map((t, i) => (
            <Animated.View key={t.title} entering={enterAt(2 + i, 40)} style={styles.tileCell}>
              <PressableScale
                onPress={t.onPress}
                haptic="tap"
                accessibilityRole="button"
                accessibilityLabel={t.title}
                accessibilityHint={t.hint}
                style={[styles.tile, { backgroundColor: c.card, borderColor: c.cardBorder, boxShadow: `0 6px 18px ${c.shadowSoft}` }]}>
                <View style={[styles.tileIcon, { backgroundColor: c.mintSoft }]}>
                  <SymbolView name={t.icon} size={22} tintColor={c.onMintSoft} />
                </View>
                <Text style={[Type.subheading, { color: c.text }]}>{t.title}</Text>
                <Text style={[Type.small, { color: c.textSecondary }]}>{t.line}</Text>
              </PressableScale>
            </Animated.View>
          ))}
        </View>
        <Text style={[Type.small, styles.center, { color: c.textSecondary }]}>Product data from Open Food Facts</Text>

        {/* Today, from the signed-in user's food log */}
        <Animated.View entering={enter(3)}>
          <TodayCard colors={c} />
        </Animated.View>

        {/* Recent scans (real, saved on this phone) */}
        <Animated.View entering={enter(4)} style={styles.section}>
          <SectionHeading
            title="Recent scans"
            colors={c}
            action={
              history.status === 'ready' && history.records.length > HOME_SCAN_COUNT ? (
                <PressableScale
                  onPress={() => router.push('/history')}
                  accessibilityRole="button"
                  accessibilityLabel={`See all ${history.records.length} saved scans`}
                  hitSlop={8}
                  style={[styles.seeAll]}>
                  <Text style={[Type.small, styles.seeAllText, { color: c.brandText }]}>See all</Text>
                  <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={12} tintColor={c.brandText} />
                </PressableScale>
              ) : null
            }
          />
          {history.status === 'loading' && (
            <View style={styles.list} accessible accessibilityLabel="Loading recent scans" accessibilityRole="progressbar">
              {[0, 1].map((i) => (
                <View key={i} style={[styles.skeleton, { backgroundColor: c.card, borderColor: c.cardBorder }]}>
                  <Skeleton width={56} height={56} radius={14} colors={c} />
                  <View style={styles.skeletonLines}>
                    <Skeleton width="70%" colors={c} />
                    <Skeleton width="45%" colors={c} />
                  </View>
                </View>
              ))}
            </View>
          )}
          {history.status === 'error' && (
            <EmptyState
              icon={{ ios: 'exclamationmark.triangle', android: 'error', web: 'error' }}
              tone="error"
              title="Couldn’t load recent scans"
              body="Your saved scans couldn’t be read from this phone right now."
              colors={c}>
              <SmallLink label="Try again" onPress={reloadHistory} colors={c} />
            </EmptyState>
          )}
          {history.status === 'ready' && latest.length > 0 && (
            <View style={styles.list}>
              {latest.map((record) => (
                <SwipeableScanRow key={record.id} record={record} colors={rowColors} palette={c} onPress={() => router.push(routeForScan(record))} />
              ))}
            </View>
          )}
          {history.status === 'ready' && latest.length === 0 && (
            <Card colors={c} style={styles.emptyCard}>
              <SymbolView name={{ ios: 'basket', android: 'shopping_basket', web: 'shopping_basket' }} size={22} tintColor={c.brandText} />
              <Text style={[Type.small, styles.flex, { color: c.textSecondary }]}>
                No scans yet. Foods you scan are saved on this phone and show up here.
              </Text>
            </Card>
          )}
          {history.saveFailed && (
            <Text style={[Type.small, { color: c.textSecondary }]}>
              Your latest scan couldn’t be saved to this phone. It will show here until the app closes.
            </Text>
          )}
        </Animated.View>

        {/* Taste picks used to rank similar foods */}
        <Animated.View entering={enter(5)} style={styles.section} onLayout={(e) => (flavorsY.current = e.nativeEvent.layout.y)}>
          <SectionHeading title="Flavors you love" colors={c} />
          <Text style={[Type.small, { color: c.textSecondary }]}>Optional. Used to rank taste matches on product pages.</Text>
          <View style={styles.chips}>
            {TASTES.map((taste) => (
              <FlavorChip key={taste} taste={taste} selected={preferences.includes(taste)} onPress={() => toggleTastePreference(taste)} colors={c} />
            ))}
          </View>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

const SAVE_LABEL = { saved: 'Saved', saving: 'Saving…', failed: 'Not saved' } as const;

/** What's logged today, the latest entry's save state, and a way into Daily Health. Signed-in only. */
function TodayCard({ colors }: { colors: PaletteColors }) {
  const router = useRouter();
  const log = useFoodLog();
  if (log.status !== 'ready') return null;
  const today = dayKey(new Date());
  const todays = log.logs.filter((l) => dayKey(new Date(l.eatenAt)) === today);
  const latest = todays[0];
  const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return (
    <Card colors={colors}>
      <View style={styles.todayHead}>
        <View style={styles.flex}>
          <Text style={[Type.label, { color: colors.brandText }]}>Today</Text>
          <Text accessibilityRole="header" style={[Type.heading, { color: colors.text }]}>
            {todays.length === 0 ? 'Nothing logged yet' : `${todays.length} ${todays.length === 1 ? 'entry' : 'entries'} logged`}
          </Text>
        </View>
        <PressableScale
          onPress={() => router.push('/search?mode=log' as Href)}
          haptic="press"
          scaleTo={0.9}
          accessibilityRole="button"
          accessibilityLabel="Log food"
          style={[styles.todayAdd, { backgroundColor: colors.primary }]}>
          <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} size={20} weight="semibold" tintColor={colors.onPrimary} />
        </PressableScale>
      </View>
      {latest && (
        <Text style={[Type.small, { color: colors.textSecondary }]} numberOfLines={2}>
          {`Latest: ${latest.name}, ${time(latest.eatenAt)} · `}
          <Text style={[styles.bold, { color: latest.saveState === 'failed' ? colors.errorText : colors.textSecondary }]}>{SAVE_LABEL[latest.saveState ?? 'saved']}</Text>
        </Text>
      )}
      <ListRow
        icon={{ ios: 'chart.bar', android: 'insights', web: 'insights' }}
        title="Daily Health"
        detail="Summaries of the foods you log"
        onPress={() => router.navigate('/health' as Href)}
        colors={colors}
      />
    </Card>
  );
}

function SmallLink({ label, onPress, colors }: { label: string; onPress: () => void; colors: PaletteColors }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" hitSlop={8} style={[styles.seeAll]}>
      <Text style={[Type.subheading, { color: colors.brandText }]}>{label}</Text>
    </PressableScale>
  );
}

function FlavorChip({ taste, selected, onPress, colors }: { taste: Taste; selected: boolean; onPress: () => void; colors: PaletteColors }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={taste}
      accessibilityState={{ checked: selected }}
      style={[
        styles.chip,
        selected ? { backgroundColor: colors.mintSoft, borderColor: colors.primary } : { backgroundColor: colors.card, borderColor: colors.cardBorder },
      ]}>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <SymbolView name={selected ? { ios: 'checkmark', android: 'check', web: 'check' } : TASTE_ICON[taste]} size={15} tintColor={selected ? colors.onMintSoft : colors.brandText} />
      </View>
      <Text style={[styles.chipText, { color: selected ? colors.onMintSoft : colors.chipText }]}>{taste}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.five,
    gap: Spacing.five,
  },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  wordmark: { fontSize: 17, fontWeight: '600', letterSpacing: 0.2 },
  hero: { alignItems: 'stretch', gap: Spacing.three },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 58,
    paddingLeft: Spacing.three,
    paddingRight: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
    marginTop: Spacing.two,
  },
  searchInput: { flex: 1, minWidth: 0, fontSize: 17, minHeight: 48 },
  searchGo: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  // Two equal columns: each cell is just under half the row, the gap makes up the rest.
  tileCell: { flexBasis: '46%', flexGrow: 1 },
  tile: { flex: 1, minHeight: 132, borderRadius: 22, borderWidth: 1, padding: Spacing.three, gap: 4 },
  tileIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two },
  section: { gap: Spacing.three },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  seeAllText: { fontWeight: '600' },
  list: { gap: Spacing.two + 2 },
  skeleton: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: 1 },
  skeletonLines: { flex: 1, gap: Spacing.two },
  emptyCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44, paddingHorizontal: Spacing.three, borderRadius: Radius.pill, borderWidth: 1 },
  chipText: { fontSize: 15, fontWeight: '500' },
  todayHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  todayAdd: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
});
