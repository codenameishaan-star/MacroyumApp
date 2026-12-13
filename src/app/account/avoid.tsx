import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { AuthLayout, authStyles, Notice } from '@/components/auth-ui';
import { TasteChip } from '@/components/taste-chip';
import { usePalette } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { getDiet } from '@/lib/app-prefs';
import { useAuth } from '@/lib/auth';
import { saveAvoidList } from '@/lib/avoid-list';
import { ALLERGENS, AVOID_FOODS } from '@/lib/diet';

const MAX_ITEM_LENGTH = 40;
const MAX_CUSTOM = 30;

/**
 * "Allergies and foods to avoid". Shown right after sign-up (onboarding=1) and
 * from Your account / Diet & allergies. Everything is optional.
 */
export default function AvoidScreen() {
  const router = useRouter();
  const colors = usePalette();
  const auth = useAuth();
  const uid = auth.status === 'signed_in' ? auth.user.uid : null;
  const onboarding = useLocalSearchParams<{ onboarding?: string }>().onboarding === '1';

  const initial = getDiet();
  const [allergens, setAllergens] = useState<string[]>(initial.allergens);
  const [custom, setCustom] = useState<string[]>(initial.customAvoid);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  const toggle = (list: string[], item: string) =>
    list.some((x) => x.toLowerCase() === item.toLowerCase()) ? list.filter((x) => x.toLowerCase() !== item.toLowerCase()) : [...list, item];
  const otherCustom = custom.filter((c) => !AVOID_FOODS.some((f) => f.label.toLowerCase() === c.toLowerCase()));

  const addCustom = () => {
    const item = text.trim().replace(/\s+/g, ' ');
    if (!item) return;
    if (item.length > MAX_ITEM_LENGTH) return setMessage({ kind: 'error', text: `Please keep each item under ${MAX_ITEM_LENGTH} characters.` });
    if (custom.length >= MAX_CUSTOM) return setMessage({ kind: 'error', text: `You can add up to ${MAX_CUSTOM} items.` });
    if (!custom.some((c) => c.toLowerCase() === item.toLowerCase())) setCustom([...custom, item]);
    setText('');
    setMessage(null);
  };

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/' as Href);
  };

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await saveAvoidList({ allergens, custom }, uid);
      leave();
    } catch {
      setMessage({
        kind: 'error',
        text: 'Saved on this phone and already in use, but it couldn’t be saved to your account right now. Check your connection and tap Save again.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      colors={colors}
      title="Allergies and foods to avoid"
      step={onboarding ? 'Step 2 of 2 · optional' : undefined}
      subtitle={
        onboarding
          ? 'Optional. Tell us what to keep out of your recommendations — you can skip this and change it any time in Your account.'
          : 'Optional. You can change this any time.'
      }>
      <Text style={[styles.body, { color: colors.text }]}>
        Select anything you’re allergic to or want to avoid. Macroyum will leave out recommended products whose
        ingredients or allergen information show they contain it. Products with missing or unclear information are
        marked “Check ingredients” instead of being shown as safe.
      </Text>

      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Common allergens</Text>
      <View style={styles.chips}>
        {ALLERGENS.map((a) => (
          <TasteChip key={a.tag} label={a.label} selected={allergens.includes(a.tag)} onPress={() => setAllergens(toggle(allergens, a.tag))} colors={colors} />
        ))}
      </View>

      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Other foods to avoid</Text>
      <View style={styles.chips}>
        {AVOID_FOODS.map((f) => (
          <TasteChip
            key={f.label}
            label={f.label}
            selected={custom.some((c) => c.toLowerCase() === f.label.toLowerCase())}
            onPress={() => setCustom(toggle(custom, f.label))}
            colors={colors}
          />
        ))}
        {otherCustom.map((c) => (
          <TasteChip key={c} label={c} selected onPress={() => setCustom(toggle(custom, c))} colors={colors} />
        ))}
      </View>

      <View style={styles.addRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={addCustom}
          placeholder="Add another food, e.g. cilantro"
          placeholderTextColor={colors.textSecondary}
          returnKeyType="done"
          maxLength={MAX_ITEM_LENGTH}
          accessibilityLabel="Add another food to avoid"
          style={[styles.input, { color: colors.text, backgroundColor: colors.card, borderColor: colors.cardBorder }]}
        />
        <ActionButton label="Add" variant="secondary" onPress={addCustom} disabled={!text.trim()} colors={colors} />
      </View>
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        Tap a selected item to remove it. Added foods are matched against the listed ingredients by name, so use the
        common English name.
      </Text>

      {message && (
        <Notice kind={message.kind} colors={colors}>
          {message.text}
        </Notice>
      )}

      <Text style={[styles.small, { color: colors.textSecondary }]}>
        {uid
          ? 'Saved to your account, so it’s there when you sign in again. Only you can see it.'
          : 'Saved on this phone. Sign in to keep it with your account.'}{' '}
        You don’t have to share any of this to use Macroyum.
      </Text>
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        Macroyum can’t guarantee that any product is safe for you. Ingredients can change, so always check the package
        label.
      </Text>

      <View style={authStyles.actions}>
        <ActionButton label="Save" variant="primary" onPress={save} loading={busy} colors={colors} />
        <ActionButton label={onboarding ? 'Skip for now' : 'Cancel'} variant="secondary" onPress={leave} disabled={busy} colors={colors} />
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 23 },
  heading: { fontSize: 18, fontWeight: '700', marginTop: Spacing.two },
  small: { fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: 1.5, paddingHorizontal: Spacing.three, fontSize: 16 },
});
