import { NativeTabs } from 'expo-router/native-tabs';

import { usePalette } from '@/constants/macroyum-palette';

/** The four main tabs: Home (search and scan), Food Tracking (logs), Daily Health (summaries), My Account (profile and settings). */
export default function AppTabs() {
  const colors = usePalette();

  return (
    <NativeTabs
      backgroundColor={colors.card}
      indicatorColor={colors.chip}
      tintColor={colors.brandText}
      iconColor={{ default: colors.textSecondary, selected: colors.brandText }}
      labelStyle={{ default: { color: colors.textSecondary }, selected: { color: colors.brandText, fontWeight: '600' } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'magnifyingglass', selected: 'magnifyingglass' }} md="search" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="habits">
        <NativeTabs.Trigger.Label>Food Tracking</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'list.bullet.clipboard', selected: 'list.bullet.clipboard.fill' }} md="assignment" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="health">
        <NativeTabs.Trigger.Label>Daily Health</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }} md="insights" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Label>My Account</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
