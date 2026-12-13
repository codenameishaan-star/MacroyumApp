import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useRouter, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { recordScan } from '@/lib/scan-history';

// Common retail food barcodes.
const FOOD_BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

export default function ScanScreen() {
  const router = useRouter();
  const colors = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const [hasScanned, setHasScanned] = useState(false);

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
      // Save this scan once (inside the lock), then let the product screen fill in its details.
      const scanId = recordScan(data);
      // Replace the scanner so closing the product screen returns to Home.
      router.replace({ pathname: '/product/[barcode]', params: { barcode: data, scanId } });
    },
    [router]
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
          <Pressable
            onPress={goHome}
            accessibilityRole="button"
            accessibilityLabel="Close scanner"
            accessibilityHint="Returns to the home screen"
            hitSlop={8}
            style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}>
            <SymbolView
              name={{ ios: 'xmark', android: 'close', web: 'close' }}
              size={20}
              weight="bold"
              tintColor="#FFFFFF"
            />
          </Pressable>
          <Text style={styles.topTitle} accessibilityRole="header">
            Scan a food
          </Text>
          <View style={styles.topSpacer} />
        </View>

        {/* Viewfinder */}
        <View style={styles.viewfinderArea} pointerEvents="none">
          <View style={[styles.viewfinder, { borderColor: colors.accent }]} />
          <Text style={styles.hint} accessibilityLiveRegion="polite">
            {hasScanned ? 'Barcode found — opening product…' : 'Line up the barcode inside the frame'}
          </Text>
        </View>
      </SafeAreaView>
    </View>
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
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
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
    borderWidth: 4,
    borderRadius: 24,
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
