import { type Href, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Notice, SetupNeeded } from '@/components/auth-ui';
import { ReminderSettings } from '@/components/reminder-settings';
import { SummaryNotificationSettings } from '@/components/summary-notification-settings';
import { Card, ListRow, LoadingState, SectionHeading } from '@/components/ui';
import { useHousehold } from '@/lib/household';
import { Type, usePalette } from '@/constants/macroyum-palette';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAppPrefs } from '@/lib/app-prefs';
import { authErrorMessage, refreshUser, resendVerification, signOut, useAuth } from '@/lib/auth';
import { useFoodLog } from '@/lib/food-log';
import { CollapsingScreen } from '@/components/collapsing-header';

/** My Account tab: sign-in status, allergies and foods to avoid, diet, notifications, data on this phone. */
export default function AccountTab() {
  const router = useRouter();
  const colors = usePalette();
  const auth = useAuth();
  const log = useFoodLog();
  const diet = useAppPrefs().prefs.diet;
  const [busy, setBusy] = useState<'refresh' | 'resend' | 'sign_out' | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(null);

  const run = async (kind: 'refresh' | 'resend' | 'sign_out', task: () => Promise<void>) => {
    setBusy(kind);
    setMessage(null);
    try {
      await task();
    } catch (e) {
      setMessage({ kind: 'error', text: authErrorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const avoidCount = diet.allergens.length + diet.customAvoid.length;
  const memberCount = useHousehold().value.members.length;
  const dietParts = [diet.vegan ? 'Vegan' : diet.vegetarian ? 'Vegetarian' : null, diet.goals.length ? `${diet.goals.length} goal${diet.goals.length === 1 ? '' : 's'}` : null].filter(Boolean);

  return (
    <CollapsingScreen title="My Account" colors={colors} contentStyle={styles.content} keyboardShouldPersistTaps="handled">

        {/* Profile and sign-in */}
        <Card colors={colors}>
          {auth.status === 'not_configured' && <SetupNeeded colors={colors} />}
          {auth.status === 'loading' && <LoadingState label="Checking your sign-in…" colors={colors} />}

          {auth.status === 'signed_out' && (
            <>
              <View style={styles.profile}>
                <View style={[styles.avatar, { backgroundColor: colors.chip }]}>
                  <SymbolView name={{ ios: 'person.fill', android: 'person', web: 'person' }} size={22} tintColor={colors.brandText} />
                </View>
                <View style={styles.flex}>
                  <Text style={[Type.subheading, { color: colors.text }]}>You’re signed out</Text>
                  <Text style={[Type.small, { color: colors.textSecondary }]}>Sign in to save food logs and keep your avoid list with your account.</Text>
                </View>
              </View>
              <ActionButton label="Sign in" variant="primary" onPress={() => router.push('/account/sign-in')} colors={colors} />
              <ActionButton label="Create an account" variant="secondary" onPress={() => router.push('/account/sign-up')} colors={colors} />
            </>
          )}

          {auth.status === 'signed_in' && (
            <>
              <View style={styles.profile}>
                <View style={[styles.avatar, { backgroundColor: colors.mintSoft }]}>
                  <Text style={[Type.subheading, { color: colors.onMintSoft }]}>{(auth.user.email?.trim()[0] ?? '?').toUpperCase()}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={[Type.small, { color: colors.textSecondary }]}>Signed in as</Text>
                  <Text style={[Type.subheading, { color: colors.text }]} numberOfLines={1}>
                    {auth.user.email ?? 'your account'}
                  </Text>
                  <Text style={[Type.small, { color: auth.user.emailVerified ? colors.successText : colors.errorText }]}>
                    {auth.user.emailVerified ? 'Email verified' : 'Email not verified yet'}
                  </Text>
                </View>
              </View>

              {!auth.user.emailVerified && (
                <>
                  <Text style={[Type.small, { color: colors.textSecondary }]}>
                    Open the verification email and tap the link, then tap “I’ve verified my email”. Check your spam folder if you can’t find it.
                  </Text>
                  <ActionButton
                    label="I’ve verified my email"
                    variant="primary"
                    loading={busy === 'refresh'}
                    disabled={busy !== null && busy !== 'refresh'}
                    onPress={() =>
                      run('refresh', async () => {
                        const verified = await refreshUser();
                        setMessage(
                          verified
                            ? { kind: 'success', text: 'Thanks! Your email is verified.' }
                            : { kind: 'info', text: 'Not verified yet. Tap the link in the email, then try again.' }
                        );
                      })
                    }
                    colors={colors}
                  />
                  <ActionButton
                    label="Resend verification email"
                    variant="secondary"
                    loading={busy === 'resend'}
                    disabled={busy !== null && busy !== 'resend'}
                    onPress={() =>
                      run('resend', async () => {
                        await resendVerification();
                        setMessage({ kind: 'success', text: 'We sent another verification email.' });
                      })
                    }
                    colors={colors}
                  />
                </>
              )}
            </>
          )}

          {message && (
            <Notice kind={message.kind} colors={colors}>
              {message.text}
            </Notice>
          )}
        </Card>

        {/* Food preferences */}
        <SectionHeading title="Food preferences" colors={colors} />
        <Card colors={colors} style={styles.listCard}>
          <ListRow
            icon={{ ios: 'exclamationmark.shield.fill', android: 'health_and_safety', web: 'health_and_safety' }}
            title="Allergies and foods to avoid"
            detail={avoidCount === 0 ? 'None set' : `${avoidCount} ${avoidCount === 1 ? 'item' : 'items'} — results that contain them are hidden or flagged`}
            hint="Opens your allergy and avoid list"
            onPress={() => router.push('/account/avoid' as Href)}
            colors={colors}
          />
          <ListRow
            icon={{ ios: 'leaf.fill', android: 'eco', web: 'eco' }}
            title="Eating style and goals"
            detail={dietParts.length ? dietParts.join(' · ') : 'Not set'}
            hint="Opens your optional eating style and nutrient goals"
            onPress={() => router.push('/preferences' as Href)}
            colors={colors}
          />
          <ListRow
            icon={{ ios: 'person.2.fill', android: 'group', web: 'group' }}
            title="Household"
            detail={memberCount === 0 ? 'Check scans for the people you shop for' : `${memberCount} ${memberCount === 1 ? 'person' : 'people'} · kept on this phone`}
            hint="Opens the people you shop for and their allergies"
            onPress={() => router.push('/household' as Href)}
            colors={colors}
          />
        </Card>
        <Text style={[Type.small, { color: colors.textSecondary }]}>
          Allergy filtering depends on Open Food Facts data, which can be missing or out of date. Always check the package label.
        </Text>

        {/* Notifications */}
        <SectionHeading title="Notifications" colors={colors} />
        <Card colors={colors}>
          {log.status === 'ready' ? (
            <ReminderSettings habits={log.habits} colors={colors} />
          ) : log.status === 'loading' ? (
            <LoadingState label="Loading your settings…" colors={colors} />
          ) : (
            <Text style={[Type.body, { color: colors.textSecondary }]}>
              {log.status === 'signed_out'
                ? 'Sign in to turn on food suggestion reminders.'
                : 'Notification settings couldn’t be loaded. Check your connection.'}
            </Text>
          )}
        </Card>
        {log.status !== 'signed_out' && (
          <Card colors={colors}>
            <SummaryNotificationSettings colors={colors} />
          </Card>
        )}

        {/* Data on this phone */}
        <SectionHeading title="Your data" colors={colors} />
        <Card colors={colors} style={styles.listCard}>
          <ListRow
            icon={{ ios: 'clock.arrow.circlepath', android: 'history', web: 'history' }}
            title="Saved scans"
            detail="Stored on this phone only"
            onPress={() => router.push('/history')}
            colors={colors}
          />
          {auth.status === 'signed_in' && (
            <ListRow
              icon={{ ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' }}
              title={busy === 'sign_out' ? 'Signing out…' : 'Sign out'}
              hint="Signs you out of Macroyum on this phone"
              tone="danger"
              onPress={() =>
                busy === null &&
                void run('sign_out', async () => {
                  await signOut();
                })
              }
              colors={colors}
            />
          )}
        </Card>
        <Text style={[Type.small, { color: colors.textSecondary }]}>
          Your allergies, foods to avoid and food logs are saved to your account. Saved scans and taste picks stay on this
          phone and aren’t uploaded.
        </Text>
    </CollapsingScreen>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.three, paddingBottom: BottomTabInset + Spacing.five },
  flex: { flex: 1, gap: 2 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  listCard: { padding: Spacing.one, gap: 0 },
});
