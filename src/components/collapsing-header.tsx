import { GlassView } from 'expo-glass-effect';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type AnimatedRef } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { hasGlass } from '@/components/ui';
import { Type, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';

/** Scroll distance over which the large title hands over to the compact bar. */
const HANDOFF = [8, 48] as const;

/**
 * A tab screen with an iOS-style large title that, as you scroll, gives way to a compact bar pinned
 * under the status bar: Liquid Glass on iOS 26, a solid bar elsewhere. The large title stays the
 * screen's header for screen readers; the compact bar is visual only.
 */
export function CollapsingScreen({
  title,
  subtitle,
  colors,
  children,
  contentStyle,
  scrollRef,
  keyboardShouldPersistTaps,
}: {
  title: string;
  subtitle?: string;
  colors: PaletteColors;
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** Pass one to scroll the screen from outside (e.g. jump to a day). */
  scrollRef?: AnimatedRef<Animated.ScrollView>;
  keyboardShouldPersistTaps?: ScrollViewProps['keyboardShouldPersistTaps'];
}) {
  const insets = useSafeAreaInsets();
  const ownRef = useAnimatedRef<Animated.ScrollView>();
  const y = useSharedValue(0);
  const [scrolled, setScrolled] = useState(false);
  const glass = hasGlass();

  const onScroll = useAnimatedScrollHandler((e) => {
    y.value = e.contentOffset.y;
  });
  // Glass can't be faded with opacity, so it switches on (with its own animation) past the hand-off.
  useAnimatedReaction(
    () => y.value > HANDOFF[1] - 12,
    (now, before) => {
      if (now !== before) scheduleOnRN(setScrolled, now);
    }
  );

  const largeTitle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [0, HANDOFF[1]], [1, 0], Extrapolation.CLAMP),
    // Pulling down past the top gently enlarges the title, as on iOS.
    transform: [{ scale: interpolate(y.value, [-120, 0], [1.08, 1], Extrapolation.CLAMP) }],
  }));
  const compactText = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, HANDOFF, [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(y.value, HANDOFF, [6, 0], Extrapolation.CLAMP) }],
  }));
  const solidBar = useAnimatedStyle(() => ({ opacity: interpolate(y.value, HANDOFF, [0, 1], Extrapolation.CLAMP) }));

  const barContent = (
    <Animated.View style={[styles.barInner, { paddingTop: insets.top }, compactText]}>
      <Text style={[Type.subheading, { color: colors.text }]} numberOfLines={1}>
        {title}
      </Text>
    </Animated.View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Animated.ScrollView
        ref={scrollRef ?? ownRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        contentContainerStyle={[contentStyle, { paddingTop: insets.top + Spacing.three }]}>
        <Animated.View style={[styles.titleBlock, largeTitle]}>
          <Text accessibilityRole="header" style={[Type.title, { color: colors.text }]}>
            {title}
          </Text>
          {subtitle ? <Text style={[Type.small, { color: colors.textSecondary }]}>{subtitle}</Text> : null}
        </Animated.View>
        {children}
      </Animated.ScrollView>

      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.bar}>
        {glass ? (
          <GlassView glassEffectStyle={{ style: scrolled ? 'regular' : 'none', animate: true, animationDuration: 0.25 }} style={StyleSheet.absoluteFill} />
        ) : (
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder, borderBottomWidth: StyleSheet.hairlineWidth }, solidBar]} />
        )}
        {barContent}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  titleBlock: { gap: Spacing.one, transformOrigin: 'left center' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0 },
  barInner: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingBottom: Spacing.two },
});
