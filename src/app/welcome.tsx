import { type Href, useRouter } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { usePalette } from '@/constants/macroyum-palette';
import { markWelcomeSeen } from '@/lib/app-prefs';

const enter = (i: number) => FadeInDown.duration(480).delay(90 * i).reduceMotion(ReduceMotion.System);

const POINTS: { icon: SymbolViewProps['name']; title: string; body: string }[] = [
  {
    icon: { ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' },
    title: 'Scan a food you love',
    body: 'See its nutrition details from Open Food Facts.',
  },
  {
    icon: { ios: 'leaf.fill', android: 'eco', web: 'eco' },
    title: 'Find similar picks',
    body: 'Discover foods in the same category with a stronger nutrition score.',
  },
  {
    icon: { ios: 'lock.fill', android: 'lock', web: 'lock' },
    title: 'Your scans stay on this phone',
    body: 'Your account is only for signing in. Scans and taste picks aren’t uploaded.',
  },
];

export default function WelcomeScreen() {
  const router = useRouter();
  const c = usePalette();

  const go = (href: Href) => {
    void markWelcomeSeen();
    router.replace(href);
  };
  const skip = () => {
    void markWelcomeSeen();
    if (router.canGoBack()) router.back();
    else router.replace('/' as Href);
  };

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Animated.View
            entering={enter(0)}
            style={[styles.hero, { backgroundColor: c.heroBase }]}>
            <View style={[styles.logo, { backgroundColor: c.accent }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <SymbolView name={{ ios: 'leaf.fill', android: 'eco', web: 'eco' }} size={20} tintColor={c.onAccent} />
            </View>
            <Text style={[styles.eyebrow, { color: c.heroEyebrow }]}>WELCOME TO MACROYUM</Text>
            <Text accessibilityRole="header" style={[styles.heroTitle, { color: c.onHero }]}>
              Love the taste.{'\n'}Find a better balance.
            </Text>
            <Text style={[styles.heroBody, { color: c.onHeroMuted }]}>
              Create a free account to get started, or sign in if you already have one.
            </Text>
          </Animated.View>

          <View style={styles.points}>
            {POINTS.map((p, i) => (
              <Animated.View key={p.title} entering={enter(i + 1)} style={styles.point}>
                <View style={[styles.pointIcon, { backgroundColor: c.chip }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <SymbolView name={p.icon} size={20} tintColor={c.brandText} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.pointTitle, { color: c.text }]}>{p.title}</Text>
                  <Text style={[styles.pointBody, { color: c.textSecondary }]}>{p.body}</Text>
                </View>
              </Animated.View>
            ))}
          </View>

          <Animated.View entering={enter(4)} style={styles.actions}>
            <Pressable
              onPress={() => go('/account/sign-up' as Href)}
              accessibilityRole="button"
              accessibilityLabel="Create an account"
              style={({ pressed }) => [
                styles.primary,
                { backgroundColor: c.accent },
                pressed && styles.pressed,
              ]}>
              <Text style={[styles.primaryText, { color: c.onAccent }]}>Create an account</Text>
              <SymbolView
                name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
                size={18}
                weight="bold"
                tintColor={c.onAccent}
              />
            </Pressable>
            <Pressable
              onPress={() => go('/account/sign-in' as Href)}
              accessibilityRole="button"
              accessibilityLabel="I already have an account. Sign in"
              style={({ pressed }) => [
                styles.secondary,
                { backgroundColor: c.card, borderColor: c.cardBorder },
                pressed && styles.pressed,
              ]}>
              <Text style={[styles.secondaryText, { color: c.text }]}>I already have an account</Text>
            </Pressable>
            <Pressable
              onPress={skip}
              accessibilityRole="button"
              accessibilityLabel="Continue without an account"
              accessibilityHint="You can sign in later from the profile button on Home"
              hitSlop={8}
              style={({ pressed }) => [styles.skip, pressed && styles.pressedText]}>
              <Text style={[styles.skipText, { color: c.brandText }]}>Continue without an account</Text>
            </Pressable>
            <Text style={[styles.note, { color: c.textSecondary }]}>
              You can scan and save foods without an account. Sign in any time from the profile button on Home.
            </Text>
          </Animated.View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    padding: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.four,
  },
  hero: {
    borderRadius: 32,
    padding: Spacing.four,
    paddingTop: Spacing.five,
    gap: Spacing.three,
    overflow: 'hidden',
  },
  leafWrap: {
    position: 'absolute',
    top: -36,
    right: -40,
    transform: [{ rotate: '-24deg' }],
  },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-8deg' }],
  },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 1.4 },
  heroTitle: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.8 },
  heroBody: { fontSize: 16, lineHeight: 24, fontWeight: '500' },
  points: { gap: Spacing.three },
  point: { flexDirection: 'row', gap: Spacing.three, alignItems: 'flex-start' },
  pointIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointTitle: { fontSize: 17, lineHeight: 23, fontWeight: '700' },
  pointBody: { fontSize: 15, lineHeight: 21 },
  actions: { gap: Spacing.three, marginTop: Spacing.two },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 60,
    borderRadius: 999,
    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.18)',
  },
  primaryText: { fontSize: 18, fontWeight: '700' },
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  secondaryText: { fontSize: 17, fontWeight: '600' },
  skip: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.two },
  skipText: { fontSize: 16, fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  pressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  pressedText: { opacity: 0.6 },
});
