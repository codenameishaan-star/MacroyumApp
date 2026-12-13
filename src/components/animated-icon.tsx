import * as SplashScreen from 'expo-splash-screen';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Keyframe, ReduceMotion } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { usePalette } from '@/constants/macroyum-palette';

const DURATION = 450;

/** Macroyum mark shown while the app starts, then a quick fade (skipped with Reduce Motion). */
export function AnimatedSplashOverlay() {
  const colors = usePalette();
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  const fadeOut = new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 1.04 }] },
  })
    .duration(DURATION)
    .reduceMotion(ReduceMotion.System);

  const mark = (
    <View style={styles.mark} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.logo, { backgroundColor: colors.accent }]}>
        <SymbolView name={{ ios: 'leaf.fill', android: 'eco', web: 'eco' }} size={34} tintColor={colors.onAccent} />
      </View>
      <Text style={[styles.wordmark, { color: colors.onHero }]}>Macroyum</Text>
    </View>
  );
  const overlay = [styles.overlay, { backgroundColor: colors.heroBase }];

  return animate ? (
    <Animated.View
      pointerEvents="none"
      entering={fadeOut.withCallback((finished) => {
        'worklet';
        if (finished) scheduleOnRN(setVisible, false);
      })}
      style={overlay}>
      {mark}
    </Animated.View>
  ) : (
    <View onLayout={() => void SplashScreen.hideAsync().finally(() => setAnimate(true))} style={overlay}>
      {mark}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 1000, alignItems: 'center', justifyContent: 'center' },
  mark: { alignItems: 'center', gap: 14 },
  logo: { width: 72, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  wordmark: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
});
