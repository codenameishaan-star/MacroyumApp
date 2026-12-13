import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { NUTRI_COLORS } from '@/components/nutrition-facts';
import { ProductImage } from '@/components/product-image';
import { Spacing } from '@/constants/theme';
import { parseFoodKind } from '@/lib/product-photo';
import type { ScanRecord } from '@/lib/scan-history';
import { savedImageLookup } from '@/lib/food-image-store';
import { rowA11yActions, showRowMenu, SwipeRow, type RowAction } from '@/components/swipe-row';
import { PressableScale } from '@/components/ui';
import type { PaletteColors } from '@/constants/macroyum-palette';
import { deleteScan } from '@/lib/scan-history';

/** A saved scan with swipe-to-delete and a long-press menu (Open, Delete). */
export function SwipeableScanRow({ record, colors, palette, onPress }: { record: ScanRecord; colors: ScanRowColors; palette: PaletteColors; onPress: () => void }) {
  const open: RowAction = { label: 'Open', icon: { ios: 'arrow.up.right', android: 'open_in_new', web: 'open_in_new' }, onPress };
  const remove: RowAction = { label: 'Delete', icon: { ios: 'trash', android: 'delete', web: 'delete' }, onPress: () => deleteScan(record.id), destructive: true };
  return (
    <SwipeRow right={remove} colors={palette}>
      <ScanHistoryRow record={record} colors={colors} onPress={onPress} onLongPress={() => showRowMenu(describe(record).title, [open, remove])} actions={[remove]} />
    </SwipeRow>
  );
}

export type ScanRowColors = {
  surface: string;
  border: string;
  text: string;
  muted: string;
  placeholder: string;
  icon: string;
  pill: string;
  pillText: string;
  shadow: string;
};

/** One saved scan. Used on Home ("Saved scans") and on the full history page. */
export function ScanHistoryRow({
  record,
  colors,
  onPress,
  onLongPress,
  actions,
}: {
  record: ScanRecord;
  colors: ScanRowColors;
  onPress: () => void;
  onLongPress?: () => void;
  /** Extra screen-reader actions (e.g. Delete). */
  actions?: RowAction[];
}) {
  const when = formatScanTime(record.scannedAt);
  const { title, subtitle } = describe(record);
  const estimated = record.scoreKind === 'estimate' || record.scoreKind === 'provisional';
  const grade = record.nutriScoreGrade && NUTRI_COLORS[record.nutriScoreGrade] ? record.nutriScoreGrade : undefined;

  const a11y = [
    title,
    subtitle,
    grade ? `Nutri-Score ${grade.toUpperCase()}` : undefined,
    record.macroyumScore !== undefined
      ? `Macroyum score ${record.macroyumScore} out of 100${estimated ? `, ${record.scoreKind}` : ''}`
      : undefined,
    record.tastes?.length ? `Taste: ${record.tastes.join(', ')}` : undefined,
    `Scanned ${when}`,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityHint={record.status === 'found' ? 'Opens the product details' : 'Opens this scan'}
      {...(actions?.length ? rowA11yActions(actions) : {})}
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border, boxShadow: `0 4px 12px ${colors.shadow}` }]}>
      {record.status === 'found' ? (
        <ProductImage
          url={record.imageUrl}
          kind={parseFoodKind(record.foodKind)}
          lookup={savedImageLookup(record.barcode, record.name, record.brand)}
          name={title}
          size="small"
          style={styles.thumb}
          background={colors.placeholder}
          tint={colors.icon}
        />
      ) : (
      <View style={[styles.thumb, { backgroundColor: colors.placeholder }]}>
        {record.status === 'looking_up' ? (
          <ActivityIndicator color={colors.icon} />
        ) : (
          <SymbolView
            name={placeholderIcon(record)}
            size={24}
            tintColor={colors.icon}
          />
        )}
      </View>
      )}

      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
        <View style={styles.metaRow}>
          {grade && (
            <View style={[styles.grade, { backgroundColor: NUTRI_COLORS[grade].bg }]}>
              <Text style={[styles.gradeText, { color: NUTRI_COLORS[grade].fg }]}>{grade.toUpperCase()}</Text>
            </View>
          )}
          {record.macroyumScore !== undefined && (
            <View style={[styles.pill, { backgroundColor: colors.pill }]}>
              <Text style={[styles.pillText, { color: colors.pillText }]}>{estimated ? '≈' : ''}
                {record.macroyumScore}/100
              </Text>
            </View>
          )}
          <Text style={[styles.when, { color: colors.muted }]} numberOfLines={1}>
            {when}
          </Text>
        </View>
      </View>

      <SymbolView
        name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        size={13}
        weight="bold"
        tintColor={colors.muted}
      />
    </PressableScale>
  );
}

/**
 * Route for opening a saved scan. Scans whose lookup didn't finish pass their id,
 * so a successful retry fills in that same record (no new record is created).
 */
export function routeForScan(record: ScanRecord) {
  const params: { barcode: string; scanId?: string } = { barcode: record.barcode };
  if (record.status === 'lookup_failed' || record.status === 'looking_up') params.scanId = record.id;
  return { pathname: '/product/[barcode]' as const, params };
}

function describe(record: ScanRecord): { title: string; subtitle: string } {
  const barcode = `Barcode ${record.barcode}`;
  switch (record.status) {
    case 'found':
      return { title: record.name ?? 'Name not listed', subtitle: record.brand ?? barcode };
    case 'not_found':
      return { title: 'Product not found', subtitle: barcode };
    case 'looking_up':
      return { title: 'Looking up product…', subtitle: barcode };
    default:
      return { title: 'Details didn’t load', subtitle: `${barcode} · tap to try again` };
  }
}

function placeholderIcon(record: ScanRecord) {
  switch (record.status) {
    case 'not_found':
      return { ios: 'magnifyingglass', android: 'search', web: 'search' } as const;
    case 'lookup_failed':
      return { ios: 'exclamationmark.triangle', android: 'error', web: 'error' } as const;
    default:
      return { ios: 'photo', android: 'image', web: 'image' } as const;
  }
}

/** "Today · 3:42 PM", "Yesterday · 9:05 AM", "Mar 4 · 1:10 PM", or with the year if not this year. */
export function formatScanTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  let day: string;
  if (dayDiff === 0) day = 'Today';
  else if (dayDiff === 1) day = 'Yesterday';
  else
    day = date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    });
  return `${day} · ${time}`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 22,
    borderWidth: 1,
  },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: 4,
  },
  grade: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  pill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  when: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
  },
});
