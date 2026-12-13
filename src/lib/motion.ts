import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { FadeIn, FadeInDown, ReduceMotion, type WithSpringConfig, type WithTimingConfig } from 'react-native-reanimated';

/**
 * One place for Macroyum's motion and touch feedback. Every animation follows the phone's
 * Reduce Motion setting (ReduceMotion.System): with it on, things appear without moving.
 */

/** Snappy, slightly soft spring for presses and small UI changes. */
export const SPRING: WithSpringConfig = { damping: 18, stiffness: 260, mass: 0.6, reduceMotion: ReduceMotion.System };
/** Calmer spring for larger movements (headers, sheets, banners). */
export const SPRING_SOFT: WithSpringConfig = { damping: 22, stiffness: 160, reduceMotion: ReduceMotion.System };
/** Charts and counters filling in. */
export const FILL: WithTimingConfig = { duration: 700, reduceMotion: ReduceMotion.System };

/** Staggered entrance for a screen's sections, top to bottom. */
export const enter = (index: number, step = 60) => FadeInDown.duration(320).delay(step * index).springify().damping(20).reduceMotion(ReduceMotion.System);
export const fadeIn = (delay = 0) => FadeIn.duration(240).delay(delay).reduceMotion(ReduceMotion.System);

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const run = (p: () => Promise<void>) => {
  // Haptics are a nicety: never let a missing engine or a denied call surface as an error.
  if (native) p().catch(() => undefined);
};

/** Touch feedback. Does nothing on web; the phone's own haptics setting still applies. */
export const haptic = {
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  press: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  select: () => run(() => Haptics.selectionAsync()),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
