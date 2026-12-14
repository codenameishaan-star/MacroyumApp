import type { Href } from 'expo-router';
import { TabList, type TabListProps, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
            <TabButton>Home</TabButton>
          </TabTrigger>
          <TabTrigger name="habits" href={'/habits' as Href} asChild>
            <TabButton>Food Tracking</TabButton>
          </TabTrigger>
          <TabTrigger name="health" href={'/health' as Href} asChild>
            <TabButton>Daily Health</TabButton>
          </TabTrigger>
          <TabTrigger name="account" href={'/account' as Href} asChild>
            <TabButton>My Account</TabButton>
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & Pick<ComponentProps<typeof Pressable>, 'ref'>;

function TabButton({ children, isFocused, ...props }: TabButtonProps) {
  const colors = usePalette();
  return (
    <Pressable {...props} style={({ pressed }) => [styles.tab, isFocused && { backgroundColor: colors.mintSoft }, pressed && styles.pressed]}>
      <Text style={[styles.tabText, { color: isFocused ? colors.onMintSoft : colors.textSecondary }]}>{children}</Text>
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
  // Equal-width tabs, so short labels like Home never get squeezed and broken mid-word.
  tab: { flex: 1, minHeight: 44, paddingHorizontal: Spacing.one, borderRadius: 999, justifyContent: 'center' },
  tabText: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  pressed: { opacity: 0.8 },
});
