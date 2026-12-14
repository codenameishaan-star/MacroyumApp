import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { recordScan } from '@/lib/scan-history';
import { GlassSurface, hasGlass, PressableScale } from '@/components/ui';
import { haptic, SPRING } from '@/lib/motion';

// Common retail food barcodes.
const FOOD_BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

export default function ScanScreen() {
  const router = useRouter();
  const colors = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const [hasScanned, setHasScanned] = useState(false);
  // Opened from Compare: return the barcode to that slot instead of opening the product page.
  const { then, slot, other } = useLocalSearchParams<{ then?: string; slot?: string; other?: string }>();

  // The camera can report the same barcode many times per second, before React
  // re-renders. This ref locks scanning synchronously after the first hit, so
  // only one product screen is ever opened per scan.
  const scanLock = useRef(false);

  const goHome = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      // `/` is Home (`(tabs)/index`); the typed-routes generator lists it only as `/index`.
      router.replace('/' as Href);
    }
  }, [router]);

  const handleBarcodeScanned = useCallback(
    ({ data }: BarcodeScanningResult) => {
      if (scanLock.current) return;
      scanLock.current = true;
      setHasScanned(true);
      haptic.success();
      if (then === 'compare') {
        const keep = typeof other === 'string' && other ? other : undefined;
        router.replace({ pathname: '/compare', params: slot === 'b' ? { a: keep, b: data } : { a: data, b: keep } } as Href);
        return;
      }
      // Save this scan once (inside the lock), then let the product screen fill in its details.
      const scanId = recordScan(data);
      // Replace the scanner so closing the product screen returns to Home.
      router.replace({ pathname: '/product/[barcode]', params: { barcode: data, scanId } });
    },
    [router, then, slot, other]
  );

  // Permission status still loading.
  if (!permission) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" accessibilityLabel="Loading camera" />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <PermissionMessage
        colors={colors}
        canAskAgain={permission.canAskAgain}
        onRequest={requestPermission}
        onOpenSettings={() => Linking.openSettings()}
        onBack={goHome}
      />
    );
  }

  return (
    <View style={styles.cameraScreen}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: [...FOOD_BARCODE_TYPES] }}
        onBarcodeScanned={hasScanned ? undefined : handleBarcodeScanned}
      />

      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        {/* Top bar */}
        <View style={styles.topBar}>
          <PressableScale
            onPress={goHome}
            haptic="tap"
            scaleTo={0.9}
            accessibilityRole="button"
            accessibilityLabel="Close scanner"
            accessibilityHint="Returns to the home screen"
            hitSlop={8}>
            <GlassSurface colors={colors} interactive tint={hasGlass() ? undefined : 'rgba(0, 0, 0, 0.55)'} style={styles.closeButton}>
              <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={20} weight="bold" tintColor="#FFFFFF" />
            </GlassSurface>
          </PressableScale>
          <Text style={styles.topTitle} accessibilityRole="header">
            Scan a food
          </Text>
          <View style={styles.topSpacer} />
        </View>

        {/* Viewfinder */}
        <View style={styles.viewfinderArea} pointerEvents="none">
          <Viewfinder locked={hasScanned} color={colors.ringStart} />
          <Text style={styles.hint} accessibilityLiveRegion="polite">
            {hasScanned ? 'Barcode found — opening product…' : 'Line up the barcode inside the frame'}
          </Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const CORNERS = [
  { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 24 },
  { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 24 },
  { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 24 },
  { bottom: 0, right: 0, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 24 },
] as const;

/**
 * Four corner brackets that breathe gently while searching and close in on the barcode once one is
 * read. Still (but still changing colour) with Reduce Motion on.
 */
function Viewfinder({ locked, color }: { locked: boolean; color: string }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (locked) {
      scale.value = withSpring(0.9, SPRING);
      return;
    }
    const t = { duration: 1100, reduceMotion: ReduceMotion.System };
    scale.value = withRepeat(withSequence(withTiming(1.04, t), withTiming(1, t)), -1);
  }, [locked, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[styles.viewfinder, animated]}>
      {CORNERS.map((c, i) => (
        <View key={i} style={[styles.corner, c, { borderColor: locked ? '#FFFFFF' : color }]} />
      ))}
    </Animated.View>
  );
}

function PermissionMessage({
  colors,
  canAskAgain,
  onRequest,
  onOpenSettings,
  onBack,
}: {
  colors: PaletteColors;
  canAskAgain: boolean;
  onRequest: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
}) {
  return (
    <SafeAreaView style={[styles.permissionScreen, { backgroundColor: colors.background }]}>
      <View style={styles.permissionContent}>
        <View style={[styles.permissionIcon, { backgroundColor: colors.chip }]}>
          <SymbolView
            name={{ ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' }}
            size={34}
            tintColor={colors.brandText}
          />
        </View>
        <Text accessibilityRole="header" style={[styles.permissionTitle, { color: colors.text }]}>
          {canAskAgain ? 'Allow camera access' : 'Camera access is off'}
        </Text>
        <Text style={[styles.permissionBody, { color: colors.textSecondary }]}>
          {canAskAgain
            ? 'Macroyum uses your camera only to read food barcodes. Nothing is recorded or saved.'
            : 'To scan barcodes, turn on camera access for this app in your phone’s Settings, then come back here.'}
        </Text>
      </View>

      <View style={styles.permissionActions}>
        {canAskAgain ? (
          <ActionButton label="Allow camera access" variant="primary" onPress={onRequest} colors={colors} />
        ) : (
          <ActionButton label="Open Settings" variant="primary" onPress={onOpenSettings} colors={colors} />
        )}
        <ActionButton label="Back to Home" variant="secondary" onPress={onBack} colors={colors} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraScreen: {
    flex: 1,
    backgroundColor: '#000000',
  },
  overlay: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  closeButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowRadius: 6,
  },
  topSpacer: {
    width: 48,
  },
  viewfinderArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.four,
    paddingHorizontal: Spacing.four,
  },
  viewfinder: {
    width: '85%',
    maxWidth: 340,
    aspectRatio: 1.6,
  },
  corner: {
    position: 'absolute',
    width: 44,
    height: 44,
  },
  hint: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
    overflow: 'hidden',
  },
  permissionScreen: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
  },
  permissionContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
  },
  permissionIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  permissionTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    textAlign: 'center',
  },
  permissionBody: {
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
    maxWidth: 320,
  },
  permissionActions: {
    gap: Spacing.three,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
});
