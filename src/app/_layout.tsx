import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { useAvoidListSync } from '@/lib/avoid-list';
import { useReminderLifecycle } from '@/lib/suggestion-reminders';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useAvoidListSync();
  useReminderLifecycle();
  return (
    <GestureHandlerRootView style={styles.root}>
    {/* Always light: the app is white and mint whatever the phone's appearance setting. */}
    <ThemeProvider value={DefaultTheme}>
      <AnimatedSplashOverlay />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="product/[barcode]" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="history" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="search" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="meal" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="household" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="shopping-list" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="compare" options={{ animation: 'slide_from_right' }} />
        {/* A native sheet that can be pulled between most and full height; the diary stays visible above it. */}
        <Stack.Screen
          name="log-food"
          options={{ presentation: 'formSheet', sheetAllowedDetents: [0.85, 1], sheetGrabberVisible: true, sheetCornerRadius: 28, sheetExpandsWhenScrolledToEdge: true }}
        />
        <Stack.Screen name="welcome" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="account/sign-in" options={{ presentation: 'modal' }} />
        <Stack.Screen name="account/sign-up" options={{ presentation: 'modal' }} />
        <Stack.Screen name="account/avoid" options={{ presentation: 'modal' }} />
        <Stack.Screen name="preferences" options={{ presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
