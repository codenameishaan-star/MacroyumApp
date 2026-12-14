import type { Href } from 'expo-router';
import { TabList, type TabListProps, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { cardSurface, usePalette } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';

/** Web version of the bottom tabs: Home, Food Tracking, Daily Health, My Account. */
export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <TabBar>
          {/* `/` is Home (`(tabs)/index`); the typed-routes generator lists it only as `/index`. */}
          <TabTrigger name="home" href={'/' as Href} asChild>
            <TabButton label="Home" icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} />
          </TabTrigger>
          <TabTrigger name="habits" href={'/habits' as Href} asChild>
            <TabButton label="Food Tracking" icon={{ ios: 'list.bullet.clipboard', android: 'assignment', web: 'assignment' }} />
          </TabTrigger>
          <TabTrigger name="health" href={'/health' as Href} asChild>
            <TabButton label="Daily Health" icon={{ ios: 'chart.pie', android: 'donut_large', web: 'donut_large' }} />
          </TabTrigger>
          <TabTrigger name="account" href={'/account' as Href} asChild>
            <TabButton label="My Account" icon={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }} />
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & Pick<ComponentProps<typeof Pressable>, 'ref'>;

/** Icon-only tab; the label is its accessible name. */
function TabButton({ label, icon, isFocused, ...props }: TabButtonProps & { label: string; icon: SymbolViewProps['name'] }) {
  const colors = usePalette();
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [styles.tab, isFocused && { backgroundColor: colors.mintSoft }, pressed && styles.pressed]}>
      <SymbolView name={icon} size={24} tintColor={isFocused ? colors.onMintSoft : colors.textSecondary} />
    </Pressable>
  );
}

function TabBar(props: TabListProps) {
  const colors = usePalette();
  return (
    <View {...props} style={styles.container}>
      <View style={[styles.bar, cardSurface(colors)]}>{props.children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', bottom: 0, width: '100%', padding: Spacing.three, alignItems: 'center' },
  bar: { flexDirection: 'row', width: '100%', gap: Spacing.one, padding: Spacing.one + 2, borderRadius: 999, borderWidth: 1, maxWidth: MaxContentWidth },
  // Equal-width icon tabs.
  tab: { flex: 1, minHeight: 48, paddingHorizontal: Spacing.one, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
});
