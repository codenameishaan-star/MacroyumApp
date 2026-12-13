import { type Href, useRouter } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { routeForScan, SwipeableScanRow, type ScanRowColors } from '@/components/scan-history-row';
import { TASTES, type Taste } from '@/components/taste-chip';
import { Card, EmptyState, ListRow, PressableScale, SectionHeading, Skeleton } from '@/components/ui';
import { Radius, Type, usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { markWelcomeSeen, useAppPrefs } from '@/lib/app-prefs';
import { useAuth } from '@/lib/auth';
import { reloadHistory, useScanHistory } from '@/lib/scan-history';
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

/** Home tab: brand line, search first, scan beside it, then recent scans and taste picks. */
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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Brand */}
        <Animated.View entering={enter(0)} style={styles.brandRow}>
          <View style={[styles.logo, { backgroundColor: c.primary }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <SymbolView name={{ ios: 'leaf.fill', android: 'eco', web: 'eco' }} size={14} tintColor={c.accent} />
          </View>
          <Text style={[styles.wordmark, { color: c.brandText }]}>Macroyum</Text>
        </Animated.View>

        {/* Welcome + search first */}
        <Animated.View entering={enter(1)} style={styles.hero}>
          <Text accessibilityRole="header" style={[Type.display, styles.center, { color: c.text }]}>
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

          <PressableScale
            onPress={openScanner}
            haptic="press"
            accessibilityRole="button"
            accessibilityLabel="Scan barcode"
            accessibilityHint="Opens the camera to scan a food barcode"
            style={[styles.scanButton, { backgroundColor: c.accent }]}>
            <SymbolView name={{ ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' }} size={20} tintColor={c.onAccent} />
            <Text style={[styles.scanText, { color: c.onAccent }]}>Scan barcode</Text>
          </PressableScale>
          <Text style={[Type.small, styles.center, { color: c.textSecondary }]}>Product data from Open Food Facts</Text>
        </Animated.View>

        {/* Today, from the signed-in user's food log */}
        <Animated.View entering={enter(2)}>
          <TodayCard colors={c} />
        </Animated.View>

        {/* Recent scans (real, saved on this phone) */}
        <Animated.View entering={enter(3)} style={styles.section}>
          <SectionHeading
            title="Recent scans"
            colors={c}
            action={
              history.status === 'ready' && history.records.length > HOME_SCAN_COUNT ? (
                <Pressable
                  onPress={() => router.push('/history')}
                  accessibilityRole="button"
                  accessibilityLabel={`See all ${history.records.length} saved scans`}
                  hitSlop={8}
                  style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
                  <Text style={[Type.small, styles.seeAllText, { color: c.brandText }]}>See all</Text>
                  <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={12} tintColor={c.brandText} />
                </Pressable>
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
        <Animated.View entering={enter(4)} style={styles.section}>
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
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
      <Text style={[Type.subheading, { color: colors.brandText }]}>{label}</Text>
    </Pressable>
  );
}

function FlavorChip({ taste, selected, onPress, colors }: { taste: Taste; selected: boolean; onPress: () => void; colors: PaletteColors }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={taste}
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [
        styles.chip,
        selected ? { backgroundColor: colors.primary, borderColor: colors.primary } : { backgroundColor: colors.card, borderColor: colors.cardBorder },
        pressed && styles.pressed,
      ]}>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <SymbolView name={selected ? { ios: 'checkmark', android: 'check', web: 'check' } : TASTE_ICON[taste]} size={15} tintColor={selected ? colors.onPrimary : colors.brandText} />
      </View>
      <Text style={[styles.chipText, { color: selected ? colors.onPrimary : colors.chipText }]}>{taste}</Text>
    </Pressable>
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
  logo: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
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
  searchInput: { flex: 1, fontSize: 17, minHeight: 48 },
  searchGo: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  scanButton: {
    flexDirection: 'row',
    alignSelf: 'center',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 48,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.pill,
  },
  scanText: { fontSize: 16, fontWeight: '600' },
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
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  todayHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  todayAdd: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
});
