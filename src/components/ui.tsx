import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { cardSurface, Radius, Type, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';

/**
 * Shared Macroyum building blocks, so every screen has the same header, cards,
 * section headings, score badges, and loading / empty states.
 */

type Icon = SymbolViewProps['name'];

export type Status = 'conflict' | 'caution' | 'unknown' | 'ok';
const STATUS_ICON: Record<Status, Icon> = {
  conflict: { ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' },
  caution: { ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' },
  unknown: { ios: 'questionmark.circle', android: 'help', web: 'help' },
  ok: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
};

/** Small status icon used beside warnings; decorative, since the text next to it says the same thing. */
export function StatusIcon({ status, color, size = 14 }: { status: Status; color: string; size?: number }) {
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <SymbolView name={STATUS_ICON[status]} size={size} tintColor={color} />
    </View>
  );
}

/** A tappable settings/list row: icon, title, optional detail, chevron. At least 56pt tall. */
export function ListRow({
  icon,
  title,
  detail,
  onPress,
  hint,
  colors,
  tone = 'neutral',
}: {
  icon: Icon;
  title: string;
  detail?: string;
  onPress: () => void;
  hint?: string;
  colors: PaletteColors;
  tone?: 'neutral' | 'danger';
}) {
  const color = tone === 'danger' ? colors.errorText : colors.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.chip }]}>
      <View style={[styles.listIcon, { backgroundColor: tone === 'danger' ? colors.errorBackground : colors.chip }]}>
        <SymbolView name={icon} size={18} tintColor={tone === 'danger' ? colors.errorText : colors.brandText} />
      </View>
      <View style={styles.headerText}>
        <Text style={[Type.subheading, { color }]}>{title}</Text>
        {detail ? <Text style={[Type.small, { color: colors.textSecondary }]}>{detail}</Text> : null}
      </View>
      <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={14} tintColor={colors.textSecondary} />
    </Pressable>
  );
}

/** Back button + large title (+ optional subtitle) used at the top of pushed screens. */
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  colors,
}: {
  title: string;
  subtitle?: string;
  /** Omit on tab screens, which have no back step. */
  onBack?: () => void;
  colors: PaletteColors;
}) {
  return (
    <View style={styles.header}>
      {onBack && (
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        accessibilityHint="Goes back to the previous screen"
        hitSlop={8}
        style={({ pressed }) => [styles.iconButton, { backgroundColor: colors.card, borderColor: colors.cardBorder }, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={18} weight="bold" tintColor={colors.text} />
      </Pressable>
      )}
      <View style={styles.headerText}>
        <Text accessibilityRole="header" style={[Type.title, { color: colors.text }]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? <Text style={[Type.small, { color: colors.textSecondary }]}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

export function Card({ children, colors, style }: { children: ReactNode; colors: PaletteColors; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, cardSurface(colors), style]}>{children}</View>;
}

/** A section title with an optional small eyebrow and trailing action. */
export function SectionHeading({
  title,
  eyebrow,
  action,
  colors,
}: {
  title: string;
  eyebrow?: string;
  action?: ReactNode;
  colors: PaletteColors;
}) {
  return (
    <View style={styles.sectionHeading}>
      <View style={styles.headerText}>
        {eyebrow ? <Text style={[Type.label, { color: colors.brandText }]}>{eyebrow}</Text> : null}
        <Text accessibilityRole="header" style={[Type.heading, { color: colors.text }]}>
          {title}
        </Text>
      </View>
      {action}
    </View>
  );
}

/**
 * The Macroyum score as a compact badge: "62/100", "≈54/100" for estimates.
 * Calculated scores are solid green; estimates and provisional scores are outlined,
 * so uncertainty is visible at a glance (the text label says which).
 */
export function ScoreBadge({
  score,
  approximate,
  calculated,
  colors,
  size = 'md',
}: {
  score: number;
  approximate: boolean;
  calculated: boolean;
  colors: PaletteColors;
  size?: 'sm' | 'md';
}) {
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        size === 'sm' ? styles.badgeSm : styles.badge,
        calculated ? { backgroundColor: colors.primary } : { backgroundColor: colors.card, borderColor: colors.primary, borderWidth: 1.5 },
      ]}>
      <Text style={[size === 'sm' ? styles.badgeValueSm : styles.badgeValue, { color: calculated ? colors.onPrimary : colors.brandText }]}>
        {approximate ? '≈' : ''}
        {score}
      </Text>
      <Text style={[styles.badgeOutOf, { color: calculated ? colors.onPrimarySecondary : colors.textSecondary }]}>/100</Text>
    </View>
  );
}

/** Icon, title, explanation and actions for empty, error and permission states. */
export function EmptyState({
  icon,
  title,
  body,
  tone = 'neutral',
  children,
  colors,
}: {
  icon: Icon;
  title: string;
  body?: string;
  tone?: 'neutral' | 'error';
  children?: ReactNode;
  colors: PaletteColors;
}) {
  return (
    <View style={styles.empty} accessibilityLiveRegion={tone === 'error' ? 'polite' : undefined}>
      <View style={[styles.emptyIcon, { backgroundColor: tone === 'error' ? colors.errorBackground : colors.emptyArt }]}>
        <SymbolView name={icon} size={30} tintColor={tone === 'error' ? colors.errorText : colors.brandText} />
      </View>
      <Text accessibilityRole="header" style={[Type.heading, styles.center, { color: colors.text }]}>
        {title}
      </Text>
      {body ? <Text style={[Type.body, styles.center, { color: colors.textSecondary }]}>{body}</Text> : null}
      {children ? <View style={styles.emptyActions}>{children}</View> : null}
    </View>
  );
}

export function LoadingState({ label, colors }: { label: string; colors: PaletteColors }) {
  return (
    <View style={styles.empty} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={colors.brandText} />
      <Text style={[Type.body, styles.center, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingTop: Spacing.two },
  headerText: { flex: 1, gap: 2 },
  iconButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  card: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, paddingVertical: Spacing.two, paddingHorizontal: Spacing.two, borderRadius: Radius.sm },
  listIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three, marginTop: Spacing.three },
  badge: { minWidth: 58, paddingVertical: 6, paddingHorizontal: 8, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  badgeSm: { minWidth: 48, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badgeValue: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  badgeValueSm: { fontSize: 16, fontWeight: '700' },
  badgeOutOf: { fontSize: 11, fontWeight: '600' },
  empty: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.five, paddingHorizontal: Spacing.three },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  emptyActions: { alignSelf: 'stretch', gap: Spacing.two },
  center: { textAlign: 'center' },
});
