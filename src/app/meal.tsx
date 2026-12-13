import { type Href, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { Notice } from '@/components/auth-ui';
import { PortionPicker } from '@/components/portion-picker';
import { Card, EmptyState, LoadingState, ScreenHeader, SectionHeading } from '@/components/ui';
import { Type, usePalette } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { deleteMeal, isRulesError, MAX_MEAL_ITEMS, portionText, saveMeal, useFoodLog, type SavedMeal } from '@/lib/food-log';
import { removeMealItem, setMealItemPortion, setMealName, startMealDraft, useMealDraft } from '@/lib/meal-draft';

/**
 * Home-cooked meals: add ingredients (from the food database, or named by the user), set each amount,
 * then log the meal or save it to reuse. Saved meals are on the user's account.
 */
export default function MealScreen() {
  const router = useRouter();
  const colors = usePalette();
  const log = useFoodLog();
  const draft = useMealDraft();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  // Opening this screen starts a new meal.
  useEffect(() => startMealDraft(), []);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/habits' as Href));
  const addIngredient = () => {
    if (draft.items.length >= MAX_MEAL_ITEMS) return setMessage({ kind: 'error', text: `A meal can have up to ${MAX_MEAL_ITEMS} ingredients.` });
    router.push('/search?mode=meal' as Href);
  };

  const save = async () => {
    if (!draft.name.trim()) return setMessage({ kind: 'error', text: 'Give the meal a name to save it.' });
    setBusy(true);
    setMessage(null);
    try {
      const id = draft.savedId ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      await saveMeal({ id, name: draft.name, items: draft.items });
      startMealDraft({ id, name: draft.name.trim(), items: draft.items });
      setMessage({ kind: 'info', text: 'Saved. It’s under “Your saved meals” next time.' });
    } catch (e) {
      setMessage({
        kind: 'error',
        text: isRulesError(e)
          ? 'Your account’s database rules don’t allow saved meals yet. The app owner needs to publish the updated firestore.rules.'
          : e instanceof Error && e.message.startsWith('You can save') ? e.message : 'Couldn’t save. Check your connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const removeSaved = (meal: SavedMeal) =>
    Alert.alert(`Delete “${meal.name}”?`, 'Only the saved recipe is deleted. Meals you already logged stay in your diary.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void deleteMeal(meal.id).catch(() => setMessage({ kind: 'error', text: 'Couldn’t delete. Check your connection and try again.' })),
      },
    ]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Home-cooked meal" subtitle="Add what went into it and how much" onBack={goBack} colors={colors} />

        {log.status === 'signed_out' && (
          <EmptyState icon={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }} title="Sign in to log meals" body="Meals are saved to your account." colors={colors}>
            <ActionButton label="Sign in" variant="primary" onPress={() => router.push('/account/sign-in')} colors={colors} />
          </EmptyState>
        )}
        {log.status === 'loading' && <LoadingState label="Loading…" colors={colors} />}
        {log.status === 'error' && <Notice kind="error" title="Couldn’t load your account" colors={colors}>Check your connection and try again.</Notice>}

        {log.status === 'ready' && (
          <>
            {draft.items.length === 0 && !draft.savedId && log.meals.length > 0 && (
              <>
                <SectionHeading title="Your saved meals" colors={colors} />
                <Card colors={colors}>
                  {log.meals.map((m) => (
                    <View key={m.id} style={styles.savedRow}>
                      <Pressable
                        onPress={() => startMealDraft(m)}
                        accessibilityRole="button"
                        accessibilityLabel={`${m.name}, ${m.items.length} ingredients`}
                        accessibilityHint="Opens this meal to log it or change it"
                        style={({ pressed }) => [styles.flex, styles.tap, pressed && styles.pressed]}>
                        <Text style={[Type.subheading, { color: colors.text }]} numberOfLines={1}>{m.name}</Text>
                        <Text style={[Type.small, { color: colors.textSecondary }]} numberOfLines={1}>{m.items.map((i) => i.name).join(', ')}</Text>
                      </Pressable>
                      <Pressable onPress={() => removeSaved(m)} accessibilityRole="button" accessibilityLabel={`Delete saved meal ${m.name}`} hitSlop={6} style={styles.iconButton}>
                        <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={18} tintColor={colors.textSecondary} />
                      </Pressable>
                    </View>
                  ))}
                </Card>
                <SectionHeading title="Or make a new one" colors={colors} />
              </>
            )}

            <Card colors={colors}>
              <Text style={[Type.subheading, { color: colors.text }]}>Meal name</Text>
              <TextInput
                value={draft.name}
                onChangeText={setMealName}
                placeholder="e.g. Chicken stir-fry"
                placeholderTextColor={colors.textSecondary}
                maxLength={100}
                accessibilityLabel="Meal name"
                style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.cardBorder }]}
              />

              <Text style={[Type.subheading, { color: colors.text }]}>Ingredients</Text>
              {draft.items.length === 0 && (
                <Text style={[Type.small, { color: colors.textSecondary }]}>Nothing added yet. Add each ingredient and the amount you used.</Text>
              )}
              {draft.items.map((item, i) => (
                <View key={`${item.barcode}-${item.name}-${i}`} style={[styles.item, { borderColor: colors.cardBorder }]}>
                  <View style={styles.itemHead}>
                    <View style={styles.flex}>
                      <Text style={[Type.body, styles.bold, { color: colors.text }]} numberOfLines={2}>{item.name}</Text>
                      <Text style={[Type.small, { color: colors.textSecondary }]}>
                        {item.barcode ? `Open Food Facts · barcode ${item.barcode}` : 'Your entry · no nutrition data'}
                        {item.portion ? ` · ${portionText(item.portion)}` : ''}
                      </Text>
                    </View>
                    <Pressable onPress={() => removeMealItem(i)} accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} hitSlop={6} style={styles.iconButton}>
                      <SymbolView name={{ ios: 'xmark.circle', android: 'cancel', web: 'cancel' }} size={20} tintColor={colors.textSecondary} />
                    </Pressable>
                  </View>
                  <PortionPicker value={item.portion} units={['g', 'ml', 'serving']} onChange={(p) => setMealItemPortion(i, p)} compact colors={colors} />
                </View>
              ))}
              <ActionButton label="Add ingredient" variant="secondary" onPress={addIngredient} colors={colors} />
            </Card>

            {message && (
              <Notice kind={message.kind} colors={colors}>
                {message.text}
              </Notice>
            )}

            <ActionButton
              label="Log this meal"
              variant="primary"
              disabled={draft.items.length === 0}
              accessibilityHint="Choose how much you ate and when, then save it to your diary"
              onPress={() => router.push({ pathname: '/log-food', params: { meal: 'draft' } })}
              colors={colors}
            />
            <ActionButton label={draft.savedId ? 'Save changes to this meal' : 'Save meal for next time'} variant="secondary" disabled={draft.items.length === 0} loading={busy} onPress={save} colors={colors} />
            <Text style={[Type.small, { color: colors.textSecondary }]}>
              Macroyum doesn’t add up nutrition for meals: ingredient amounts are recorded as you enter them. Saved meals stay on your account only.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingBottom: Spacing.six },
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
  tap: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: Spacing.three, fontSize: 16 },
  item: { gap: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
