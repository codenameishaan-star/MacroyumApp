import { NativeTabs } from 'expo-router/native-tabs';

import { usePalette } from '@/constants/macroyum-palette';

/**
 * The four main tabs: Home (search and scan), Food Tracking (logs), Daily Health (summaries), My Account (profile and settings).
 * Icons only; each hidden label is still read out as the tab's name by screen readers.
 */
export default function AppTabs() {
  const colors = usePalette();

  return (
    <NativeTabs
      backgroundColor={colors.card}
      indicatorColor={colors.mintSoft}
      tintColor={colors.primary}
      iconColor={{ default: colors.textSecondary, selected: colors.primary }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label hidden>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'magnifyingglass', selected: 'magnifyingglass' }} md="search" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="habits">
        <NativeTabs.Trigger.Label hidden>Food Tracking</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'list.bullet.clipboard', selected: 'list.bullet.clipboard.fill' }} md="assignment" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="health">
        <NativeTabs.Trigger.Label hidden>Daily Health</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'chart.pie', selected: 'chart.pie.fill' }} md="donut_large" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Label hidden>My Account</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
