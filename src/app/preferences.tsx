import { type Href, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { TasteChip } from '@/components/taste-chip';
import { usePalette } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { NO_DIET, setDiet, useAppPrefs, type Diet } from '@/lib/app-prefs';
import { ALLERGENS, GOALS } from '@/lib/diet';

/** Optional dietary preferences, chosen by the user and kept on this phone. */
export default function PreferencesScreen() {
  const router = useRouter();
  const colors = usePalette();
  const { prefs } = useAppPrefs();
  const diet = prefs.diet;

  const update = (next: Partial<Diet>) => void setDiet({ ...diet, ...next });
  const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const avoidCount = diet.allergens.length + diet.customAvoid.length;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
          Diet & allergies
        </Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Optional. Macroyum uses your choices to flag scanned products and to hide alternatives that clearly don’t
          fit. They’re saved only on this phone.
        </Text>

        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Eating style</Text>
        <View style={styles.chips}>
          <TasteChip label="Vegetarian" selected={diet.vegetarian || diet.vegan} onPress={() => update(diet.vegetarian || diet.vegan ? { vegetarian: false, vegan: false } : { vegetarian: true })} colors={colors} />
          <TasteChip label="Vegan" selected={diet.vegan} onPress={() => update({ vegan: !diet.vegan })} colors={colors} />
        </View>

        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Allergies and foods to avoid</Text>
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          {avoidCount === 0
            ? 'Nothing selected.'
            : `${avoidCount} selected: ${[...ALLERGENS.filter((a) => diet.allergens.includes(a.tag)).map((a) => a.label), ...diet.customAvoid].join(', ')}.`}
        </Text>
        <ActionButton
          label="Edit allergies and foods to avoid"
          variant="secondary"
          onPress={() => router.push('/account/avoid' as Href)}
          colors={colors}
        />

        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Goals</Text>
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          Alternatives that do better on your goals are noted, and break ties between equally good taste matches.
        </Text>
        <View style={styles.chips}>
          {GOALS.map((g) => (
            <TasteChip
              key={g.id}
              label={g.label}
              selected={diet.goals.includes(g.id)}
              onPress={() => update({ goals: toggle(diet.goals, g.id) })}
              colors={colors}
            />
          ))}
        </View>

        <View style={[styles.notice, { backgroundColor: colors.chip, borderColor: colors.cardBorder }]}>
          <Text style={[styles.small, { color: colors.text }]}>
            These are your own choices, checked against the allergens and ingredients listed in Open Food Facts,
            which can be incomplete or out of date. Macroyum can’t diagnose or manage any medical condition or
            allergy. Always read the package, and follow your doctor’s or dietitian’s advice.
          </Text>
        </View>

        <View style={styles.actions}>
          <ActionButton label="Done" variant="primary" onPress={close} colors={colors} />
          <ActionButton
            label="Clear eating style and goals"
            variant="secondary"
            onPress={() => void setDiet({ ...NO_DIET, allergens: diet.allergens, customAvoid: diet.customAvoid })}
            colors={colors}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    padding: Spacing.four,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  title: { fontSize: 30, fontWeight: '700' },
  heading: { fontSize: 19, fontWeight: '700', marginTop: Spacing.two },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  notice: { borderRadius: 16, borderWidth: 1, padding: Spacing.three, marginTop: Spacing.two },
  actions: { gap: Spacing.two, marginTop: Spacing.two },
});
