import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ActionSheetIOS, Alert, Platform, StyleSheet, Text } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { PressableScale } from '@/components/ui';
import type { PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { haptic } from '@/lib/motion';

export type RowAction = { label: string; icon: SymbolViewProps['name']; onPress: () => void; destructive?: boolean };

/**
 * A list row you can swipe: right reveals `left` (e.g. Log again), left reveals `right` (e.g. Delete).
 * Swiping is a shortcut only: give the row the same actions through `rowA11yActions` and a long press.
 */
export function SwipeRow({ children, left, right, colors }: { children: ReactNode; left?: RowAction; right?: RowAction; colors: PaletteColors }) {
  const render = (a: RowAction) => (_p: unknown, _t: unknown, methods: SwipeableMethods) => (
    <PressableScale
      haptic={a.destructive ? 'warning' : 'tap'}
      onPress={() => {
        methods.close();
        a.onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={a.label}
      style={[styles.action, { backgroundColor: a.destructive ? colors.errorBackground : colors.chip }]}>
      <SymbolView name={a.icon} size={20} tintColor={a.destructive ? colors.errorText : colors.brandText} />
      <Text style={[styles.actionText, { color: a.destructive ? colors.errorText : colors.brandText }]}>{a.label}</Text>
    </PressableScale>
  );
  return (
    <Swipeable
      friction={1.6}
      leftThreshold={48}
      rightThreshold={48}
      overshootLeft={false}
      overshootRight={false}
      onSwipeableWillOpen={() => haptic.select()}
      renderLeftActions={left ? render(left) : undefined}
      renderRightActions={right ? render(right) : undefined}>
      {children}
    </Swipeable>
  );
}

/** Screen-reader custom actions matching a row's swipe and long-press actions. */
export function rowA11yActions(actions: RowAction[]) {
  return {
    accessibilityActions: actions.map((a) => ({ name: a.label, label: a.label })),
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => actions.find((a) => a.label === e.nativeEvent.actionName)?.onPress(),
  };
}

/** Long-press menu: a native action sheet on iOS, an alert with the same choices on Android. */
export function showRowMenu(title: string, actions: RowAction[]) {
  haptic.press();
  if (Platform.OS === 'ios') {
    const labels = [...actions.map((a) => a.label), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: labels, cancelButtonIndex: labels.length - 1, destructiveButtonIndex: actions.map((a, i) => (a.destructive ? i : -1)).filter((i) => i >= 0) },
      (i) => actions[i]?.onPress()
    );
  } else if (Platform.OS === 'android') {
    // Android alerts take three buttons; tapping outside cancels.
    Alert.alert(title, undefined, actions.slice(0, 3).map((a) => ({ text: a.label, style: a.destructive ? 'destructive' : 'default', onPress: a.onPress })), { cancelable: true });
  }
}

const styles = StyleSheet.create({
  action: { width: 96, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 14, marginVertical: 2, marginHorizontal: Spacing.one },
  actionText: { fontSize: 13, fontWeight: '600' },
});
