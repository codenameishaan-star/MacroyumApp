import { useEffect, useId, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { PressableScale } from '@/components/ui';
import { Type, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { barFractions, meterScale, ringGeometry, smoothPath, weekStrip, type ChartPoint, type ScorePoint } from '@/lib/chart-math';
import { FILL, haptic } from '@/lib/motion';

/**
 * Macroyum's charts. Each draws only the values passed in, animates in (or appears at once with
 * Reduce Motion on), and has a text equivalent for screen readers. Colours are brand or neutral only:
 * no red/green judgement.
 */

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** A whole number that counts up to `target` when it appears or changes. */
export function useCountUp(target: number): number {
  const v = useSharedValue(0);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    v.value = withTiming(target, FILL);
  }, [target, v]);
  useAnimatedReaction(
    () => Math.round(v.value),
    (now, before) => {
      if (now !== before) scheduleOnRN(setShown, now);
    }
  );
  return shown;
}

/** A progress ring with content in the middle. `fraction` is 0–1. */
export function Ring({
  fraction,
  size = 128,
  stroke = 12,
  color,
  track,
  label,
  gradient,
  duration,
  children,
}: {
  fraction: number;
  size?: number;
  stroke?: number;
  color: string;
  /** Optional start and end colours, drawn round the ring instead of `color`. */
  gradient?: readonly [string, string];
  /** Sweep time in ms (default: the shared fill timing). */
  duration?: number;
  track: string;
  /** What the ring shows, read by screen readers instead of the drawing. */
  label: string;
  children?: ReactNode;
}) {
  const { r, c, offset } = ringGeometry(size, stroke, fraction);
  const dash = useSharedValue(c);
  const id = `ring${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  useEffect(() => {
    dash.value = withTiming(offset, duration ? { ...FILL, duration } : FILL);
  }, [offset, dash, duration]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: dash.value }));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={styles.ringSvg}>
        {gradient && (
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={gradient[0]} />
              <Stop offset="1" stopColor={gradient[1]} />
            </LinearGradient>
          </Defs>
        )}
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={gradient ? `url(#${id})` : color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          strokeOpacity={fraction > 0 ? 1 : 0}
          animatedProps={animatedProps}
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {children}
      </View>
    </View>
  );
}

function Bar({ fraction, selected, colors }: { fraction: number; selected: boolean; colors: PaletteColors }) {
  // A day with one entry next to a busy day still gets a visible sliver.
  const shown = fraction > 0 ? Math.max(fraction, 0.04) : 0;
  const h = useSharedValue(0);
  useEffect(() => {
    h.value = withTiming(shown, FILL);
  }, [shown, h]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleY: h.value }] }));
  return (
    <View style={styles.barTrack}>
      <Animated.View style={[styles.barFill, { backgroundColor: selected ? colors.brandText : colors.primary }, animated]} />
    </View>
  );
}

/**
 * Vertical bars (entries per day or month). Each bar is a button that reads its own value;
 * the summary line underneath says the same for everyone.
 */
export function Bars({
  points,
  selected,
  onSelect,
  summary,
  colors,
  height = 120,
}: {
  points: readonly ChartPoint[];
  selected?: string;
  onSelect?: (key: string) => void;
  summary: string;
  colors: PaletteColors;
  height?: number;
}) {
  const fractions = barFractions(points.map((p) => p.value));
  const dense = points.length > 12;
  return (
    <View style={styles.bars}>
      <View style={[styles.barRow, { height, gap: dense ? 2 : Spacing.two }]}>
        {points.map((p, i) => (
          <PressableScale
            key={p.key}
            disabled={!onSelect}
            onPress={() => onSelect?.(p.key)}
            haptic="select"
            scaleTo={0.92}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === p.key }}
            accessibilityLabel={`${p.longLabel}: ${p.value} ${p.value === 1 ? 'entry' : 'entries'}`}
            style={styles.barCol}>
            <Bar fraction={fractions[i]} selected={selected === p.key} colors={colors} />
          </PressableScale>
        ))}
      </View>
      <View style={[styles.barLabels, { gap: dense ? 2 : Spacing.two }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {points.map((p, i) => (
          <Text key={p.key} style={[styles.barLabel, { color: selected === p.key ? colors.text : colors.textSecondary }]} numberOfLines={1}>
            {/* Every day is labelled in a week; in a month, every fifth so the numbers stay readable. */}
            {!dense || i === 0 || (i + 1) % 5 === 0 ? p.label : ''}
          </Text>
        ))}
      </View>
      <Text style={[Type.small, { color: colors.textSecondary }]}>{summary}</Text>
    </View>
  );
}

/**
 * A smooth line of scores (0–100) across a period, with a soft fill underneath. Days without a score
 * leave a gap (a lone scored day shows as a dot). It wipes in from the left; the summary text says the same.
 */
export function Trend({ points, summary, colors, height = 120 }: { points: readonly ScorePoint[]; summary: string; colors: PaletteColors; height?: number }) {
  const [width, setWidth] = useState(0);
  const id = `trend${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const reveal = useSharedValue(0);
  const segments = width ? smoothPath(points.map((p) => p.value), width, height, 6) : [];
  const latest = segments.at(-1)?.points.at(-1);
  const dense = points.length > 12;
  useEffect(() => {
    if (width) reveal.value = withTiming(width, { ...FILL, duration: 900 });
  }, [width, reveal]);
  const clip = useAnimatedProps(() => ({ width: reveal.value }));
  return (
    <View style={styles.bars}>
      <View
        style={{ height }}
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden>
        {width > 0 && (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.primary} stopOpacity={0.22} />
                <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
              </LinearGradient>
              <ClipPath id={`${id}c`}>
                <AnimatedRect x={0} y={0} height={height} animatedProps={clip} />
              </ClipPath>
            </Defs>
            {[0.25, 0.5, 0.75].map((g) => (
              <Rect key={g} x={0} y={6 + (height - 12) * g} width={width} height={1} fill={colors.chip} />
            ))}
            {segments.map((seg, i) => (
              <Path key={`a${i}`} d={seg.area} fill={`url(#${id}f)`} clipPath={`url(#${id}c)`} />
            ))}
            {segments.map((seg, i) => (
              <Path key={`l${i}`} d={seg.d} stroke={colors.primary} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" clipPath={`url(#${id}c)`} />
            ))}
            {segments
              .filter((seg) => seg.points.length === 1)
              .map((seg, i) => (
                <Circle key={`d${i}`} cx={seg.points[0].x} cy={seg.points[0].y} r={4} fill={colors.primary} />
              ))}
            {latest && <Circle cx={latest.x} cy={latest.y} r={5.5} fill={colors.card} stroke={colors.primary} strokeWidth={3} />}
          </Svg>
        )}
      </View>
      <View style={[styles.barLabels, { gap: dense ? 2 : Spacing.two }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {points.map((p, i) => (
          <Text key={p.key} style={[styles.barLabel, { color: colors.textSecondary }]} numberOfLines={1}>
            {!dense || i === 0 || (i + 1) % 5 === 0 ? p.label : ''}
          </Text>
        ))}
      </View>
      <Text style={[Type.small, { color: colors.textSecondary }]}>{summary}</Text>
    </View>
  );
}

/** A horizontal meter: amount against a reference, with a marker at the reference. Drawing only; pair it with text. */
export function Meter({ value, reference, colors }: { value: number; reference: number; colors: PaletteColors }) {
  const { fill, marker } = meterScale(value, reference);
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(fill, FILL);
  }, [fill, w]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleX: w.value }] }));
  return (
    <View style={[styles.meter, { backgroundColor: colors.chip }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Animated.View style={[styles.meterFill, { backgroundColor: colors.primary }, animated]} />
      {marker > 0 && <View style={[styles.meterMarker, { left: `${marker * 100}%`, backgroundColor: colors.text }]} />}
    </View>
  );
}

/**
 * Monday–Sunday with a dot per entry (up to three). Swipe sideways, or use the arrows a screen reader
 * offers, to move between weeks; future weeks aren't shown. Days with entries can be tapped.
 */
export function WeekStrip({
  eatenAt,
  onSelectDay,
  colors,
}: {
  eatenAt: readonly string[];
  onSelectDay: (key: string) => void;
  colors: PaletteColors;
}) {
  const [weeksBack, setWeeksBack] = useState(0);
  const now = new Date();
  const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7 * weeksBack);
  const days = weekStrip(eatenAt, anchor, now);
  const move = (by: number) => {
    setWeeksBack((w) => {
      const next = Math.max(0, w + by);
      if (next !== w) haptic.select();
      return next;
    });
  };
  const swipe = Gesture.Pan()
    .activeOffsetX([-24, 24])
    .failOffsetY([-12, 12])
    .onEnd((e) => {
      if (Math.abs(e.translationX) > 50) scheduleOnRN(move, e.translationX > 0 ? 1 : -1);
    });
  const range = `${days[0].date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${days[6].date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  return (
    <GestureDetector gesture={swipe}>
      <View
        style={styles.week}
        accessible={false}
        accessibilityActions={[{ name: 'increment', label: 'Next week' }, { name: 'decrement', label: 'Previous week' }]}
        onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'increment' ? -1 : 1)}>
        <Text style={[Type.label, { color: colors.brandText }]}>{weeksBack === 0 ? 'This week' : range}</Text>
        <View style={styles.weekRow}>
          {days.map((d) => (
            <PressableScale
              key={d.key}
              disabled={d.count === 0}
              onPress={() => onSelectDay(d.key)}
              haptic="select"
              scaleTo={0.9}
              accessibilityRole="button"
              accessibilityState={{ disabled: d.count === 0 }}
              accessibilityLabel={`${d.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${d.isToday ? ', today' : ''}: ${d.isFuture ? 'still to come' : `${d.count} ${d.count === 1 ? 'entry' : 'entries'}`}`}
              accessibilityHint={d.count ? 'Shows this day in your diary' : undefined}
              style={[styles.weekDay, d.isFuture && styles.future]}>
              <Text style={[styles.weekLetter, { color: colors.textSecondary }]}>{d.date.toLocaleDateString(undefined, { weekday: 'narrow' })}</Text>
              <View style={[styles.weekDate, d.isToday && { backgroundColor: colors.mintSoft }]}>
                <Text style={[styles.weekNum, { color: d.isToday ? colors.onMintSoft : colors.text }]}>{d.date.getDate()}</Text>
              </View>
              <View style={styles.dots}>
                {Array.from({ length: Math.min(3, d.count) }, (_, i) => (
                  <View key={i} style={[styles.dot, { backgroundColor: colors.brandText }]} />
                ))}
              </View>
            </PressableScale>
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  ringSvg: { transform: [{ rotate: '-90deg' }] },
  bars: { gap: Spacing.two },
  barRow: { flexDirection: 'row', alignItems: 'flex-end' },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end', minWidth: 6 },
  barTrack: { flex: 1, width: 8, alignSelf: 'center', borderRadius: 4, overflow: 'hidden', justifyContent: 'flex-end' },
  barFill: { height: '100%', borderRadius: 4, transformOrigin: 'bottom' },
  barLabels: { flexDirection: 'row' },
  barLabel: { flex: 1, minWidth: 6, fontSize: 11, textAlign: 'center' },
  meter: { height: 8, borderRadius: 4, overflow: 'visible', justifyContent: 'center' },
  meterFill: { position: 'absolute', left: 0, top: 0, bottom: 0, right: 0, borderRadius: 4, transformOrigin: 'left' },
  meterMarker: { position: 'absolute', width: 2, top: -3, bottom: -3, marginLeft: -1, borderRadius: 1 },
  week: { gap: Spacing.two },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between' },
  weekDay: { flex: 1, alignItems: 'center', gap: 4, minHeight: 64, paddingVertical: 4 },
  future: { opacity: 0.4 },
  weekLetter: { fontSize: 12, fontWeight: '600' },
  weekDate: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  weekNum: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', gap: 3, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
