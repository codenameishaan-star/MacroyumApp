import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, type PressableProps, type StyleProp, StyleSheet, Text, View, type DimensionValue, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { cardSurface, Radius, Type, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { haptic as haptics, SPRING } from '@/lib/motion';

/**
 * Shared Macroyum building blocks, so every screen has the same header, cards,
 * section headings, score badges, and loading / empty states.
 */

type Icon = SymbolViewProps['name'];

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A Pressable that springs down slightly while touched (and dims a touch, so the press still shows
 * with Reduce Motion on), with optional haptic feedback on press. Use it for every tappable surface.
 */
export function PressableScale({
  style,
  haptic,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  onPress,
  ...rest
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; haptic?: keyof typeof haptics; scaleTo?: number }) {
  const pressed = useSharedValue(0);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: 1 - (1 - scaleTo) * pressed.value }], opacity: 1 - 0.12 * pressed.value }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        pressed.value = withSpring(1, SPRING);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.value = withSpring(0, SPRING);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) haptics[haptic]();
        onPress?.(e);
      }}
      style={[style, animated]}
    />
  );
}

let glassAvailable: boolean | undefined;
/** Liquid Glass needs iOS 26; elsewhere surfaces fall back to the solid card look. */
export function hasGlass(): boolean {
  if (glassAvailable === undefined) {
    try {
      glassAvailable = Platform.OS === 'ios' && isLiquidGlassAvailable();
    } catch {
      glassAvailable = false;
    }
  }
  return glassAvailable;
}

/**
 * A floating surface (header bars, banners, floating controls): Liquid Glass on iOS 26, a solid card
 * elsewhere. Not for content cards: glass is meant for the layer above content, and iOS swaps it for
 * a solid fill on its own when Reduce Transparency is on.
 */
export function GlassSurface({
  children,
  colors,
  style,
  tint,
  interactive,
}: {
  children: ReactNode;
  colors: PaletteColors;
  style?: StyleProp<ViewStyle>;
  /** Optional colour wash over the glass. */
  tint?: string;
  interactive?: boolean;
}) {
  if (hasGlass())
    return (
      <GlassView glassEffectStyle="regular" tintColor={tint} isInteractive={interactive} style={[styles.glass, style]}>
        {children}
      </GlassView>
    );
  return <View style={[styles.glass, cardSurface(colors), tint ? { backgroundColor: tint } : null, style]}>{children}</View>;
}

/** A loading placeholder bar that gently pulses (holds still with Reduce Motion on). Hidden from screen readers. */
export function Skeleton({ width = '100%', height = 14, radius = 7, colors, style }: { width?: DimensionValue; height?: number; radius?: number; colors: PaletteColors; style?: StyleProp<ViewStyle> }) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    const t = { duration: 700, reduceMotion: ReduceMotion.System };
    pulse.value = withRepeat(withSequence(withTiming(0.45, t), withTiming(1, t)), -1);
  }, [pulse]);
  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <Animated.View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ width, height, borderRadius: radius, backgroundColor: colors.chip }, animated, style]} />;
}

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
    <PressableScale
      onPress={onPress}
      haptic="tap"
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      accessibilityHint={hint}
      style={styles.listRow}>
      <View style={[styles.listIcon, { backgroundColor: tone === 'danger' ? colors.errorBackground : colors.chip }]}>
        <SymbolView name={icon} size={18} tintColor={tone === 'danger' ? colors.errorText : colors.brandText} />
      </View>
      <View style={styles.headerText}>
        <Text style={[Type.subheading, { color }]}>{title}</Text>
        {detail ? <Text style={[Type.small, { color: colors.textSecondary }]}>{detail}</Text> : null}
      </View>
      <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={14} tintColor={colors.textSecondary} />
    </PressableScale>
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
      <PressableScale
        onPress={onBack}
        haptic="tap"
        scaleTo={0.92}
        accessibilityRole="button"
        accessibilityLabel="Back"
        accessibilityHint="Goes back to the previous screen"
        hitSlop={8}
        style={[styles.iconButton, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={18} weight="bold" tintColor={colors.text} />
      </PressableScale>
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
        calculated ? { backgroundColor: colors.mintSoft } : { backgroundColor: colors.card, borderColor: colors.primary, borderWidth: 1.5 },
      ]}>
      <Text style={[size === 'sm' ? styles.badgeValueSm : styles.badgeValue, { color: calculated ? colors.onMintSoft : colors.brandText }]}>
        {approximate ? '≈' : ''}
        {score}
      </Text>
      <Text style={[styles.badgeOutOf, { color: calculated ? colors.onMintSoft : colors.textSecondary }]}>/100</Text>
    </View>
  );
}

/** The Macroyum logo: a white leaf on a mint rounded square. Decorative; hidden from screen readers. */
export function BrandMark({ size = 44, colors }: { size?: number; colors: PaletteColors }) {
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', boxShadow: `0 6px 16px ${colors.shadow}` }}>
      <SymbolView name={{ ios: 'leaf.fill', android: 'eco', web: 'eco' }} size={size * 0.5} tintColor={colors.onPrimary} />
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
  glass: { borderRadius: Radius.lg, overflow: 'hidden' },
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
