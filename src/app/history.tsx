import { type Href, useRouter } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { routeForScan, SwipeableScanRow, type ScanRowColors } from '@/components/scan-history-row';
import { EmptyState, LoadingState, ScreenHeader } from '@/components/ui';
import { Type, usePalette } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { reloadHistory, useScanHistory } from '@/lib/scan-history';

/** Every saved scan, newest first. */
export default function HistoryScreen() {
  const router = useRouter();
  const colors = usePalette();
  const history = useScanHistory();

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/' as Href);
  };

  const rowColors: ScanRowColors = {
    surface: colors.card,
    border: colors.cardBorder,
    text: colors.text,
    muted: colors.textSecondary,
    placeholder: colors.chip,
    icon: colors.brandText,
    pill: colors.chip,
    pillText: colors.chipText,
    shadow: colors.shadowSoft,
  };

  const count = history.records.length;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.inner}>
        <ScreenHeader
          title="Saved scans"
          subtitle={history.status === 'ready' && count > 0 ? (count === 1 ? '1 scan saved on this phone' : `${count} scans saved on this phone`) : undefined}
          onBack={goBack}
          colors={colors}
        />
      </View>

      {history.status === 'loading' && <LoadingState label="Loading saved scans…" colors={colors} />}

      {history.status === 'error' && (
        <EmptyState
          icon={{ ios: 'exclamationmark.triangle', android: 'error', web: 'error' }}
          tone="error"
          title="Couldn’t load saved scans"
          body="Your saved scans couldn’t be read from this phone right now."
          colors={colors}>
          <ActionButton label="Try again" variant="primary" onPress={reloadHistory} colors={colors} />
        </EmptyState>
      )}

      {history.status === 'ready' && count === 0 && (
        <EmptyState
          icon={{ ios: 'basket.fill', android: 'shopping_basket', web: 'shopping_basket' }}
          title="No saved scans yet"
          body="Every food you scan is saved here on this phone, newest first."
          colors={colors}>
          <ActionButton
            label="Scan a food"
            variant="primary"
            colors={colors}
            onPress={() => router.push('/scan')}
            accessibilityHint="Opens the camera to scan a barcode"
          />
        </EmptyState>
      )}

      {history.status === 'ready' && count > 0 && (
        <FlatList
          data={history.records}
          keyExtractor={(record) => record.id}
          renderItem={({ item }) => <SwipeableScanRow record={item} colors={rowColors} palette={colors} onPress={() => router.push(routeForScan(item))} />}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListFooterComponent={
            history.saveFailed ? (
              <Text style={[Type.small, styles.footer, { color: colors.textSecondary }]}>
                Your latest scan couldn’t be saved to this phone. It will show here until the app closes.
              </Text>
            ) : undefined
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  inner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.four, paddingBottom: Spacing.three },
  list: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.six },
  separator: { height: Spacing.two + 2 },
  footer: { textAlign: 'center', marginTop: Spacing.four },
});
