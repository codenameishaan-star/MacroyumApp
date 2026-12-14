import { type Href, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { TasteChip } from '@/components/taste-chip';
import { Card, EmptyState, ListRow, LoadingState, ScreenHeader, SectionHeading } from '@/components/ui';
import { type PaletteColors, Type, usePalette } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { confirmAction } from '@/lib/confirm';
import { ALLERGENS, AVOID_FOODS } from '@/lib/diet';
import { MAX_MEMBERS, MAX_NAME_LENGTH, type Member, type MemberDiet, removeMember, saveMember, useHousehold } from '@/lib/household';

const EMPTY_DIET: MemberDiet = { vegetarian: false, vegan: false, allergens: [], customAvoid: [] };

/** Household: people you shop for, each with their own allergies and foods to avoid. Kept on this phone only. */
export default function HouseholdScreen() {
  const router = useRouter();
  const colors = usePalette();
  const household = useHousehold();
  const [editing, setEditing] = useState<Member | 'new' | null>(null);
  const members = household.value.members;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/account' as Href));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader
            title="Household"
            subtitle="Check every scan for the people you shop for"
            onBack={editing ? () => setEditing(null) : back}
            colors={colors}
          />

          {household.status === 'loading' && <LoadingState label="Loading household…" colors={colors} />}
          {household.status === 'error' && (
            <EmptyState
              icon={{ ios: 'exclamationmark.triangle', android: 'error', web: 'error' }}
              tone="error"
              title="Couldn’t load your household"
              body="It couldn’t be read from this phone right now. Close this screen and open it again."
              colors={colors}
            />
          )}

          {household.status === 'ready' && editing && (
            <MemberEditor
              member={editing === 'new' ? undefined : editing}
              colors={colors}
              onDone={() => setEditing(null)}
            />
          )}

          {household.status === 'ready' && !editing && (
            <>
              {members.length === 0 ? (
                <EmptyState
                  icon={{ ios: 'person.2.fill', android: 'group', web: 'group' }}
                  title="No one added yet"
                  body="Add the people you buy food for. Each product page then shows, for each person, whether its listed ingredients include their allergens or foods to avoid."
                  colors={colors}
                />
              ) : (
                <Card colors={colors} style={styles.listCard}>
                  {members.map((m) => (
                    <ListRow
                      key={m.id}
                      icon={{ ios: 'person.fill', android: 'person', web: 'person' }}
                      title={m.name}
                      detail={summary(m.diet)}
                      hint="Opens this person’s allergies and foods to avoid"
                      onPress={() => setEditing(m)}
                      colors={colors}
                    />
                  ))}
                </Card>
              )}
              {members.length < MAX_MEMBERS ? (
                <ActionButton label="Add a person" variant="primary" onPress={() => setEditing('new')} colors={colors} />
              ) : (
                <Text style={[Type.small, { color: colors.textSecondary }]}>You can add up to {MAX_MEMBERS} people.</Text>
              )}
              {household.saveFailed && (
                <Text style={[Type.small, { color: colors.errorText }]}>
                  The latest change couldn’t be saved on this phone. It works until the app closes.
                </Text>
              )}
              <Text style={[Type.small, { color: colors.textSecondary }]}>
                Kept only on this phone, never sent to your account or anyone else. Checks use what Open Food Facts
                lists, which can be incomplete. Not medical or allergy advice: always check the package label.
              </Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function summary(d: MemberDiet): string {
  const parts: string[] = [];
  if (d.vegan) parts.push('Vegan');
  else if (d.vegetarian) parts.push('Vegetarian');
  const count = d.allergens.length + d.customAvoid.length;
  if (count) parts.push(`${count} ${count === 1 ? 'thing' : 'things'} to avoid`);
  return parts.length ? parts.join(' · ') : 'Nothing set yet';
}

function MemberEditor({ member, colors, onDone }: { member?: Member; colors: PaletteColors; onDone: () => void }) {
  const [name, setName] = useState(member?.name ?? '');
  const [diet, setDiet] = useState<MemberDiet>(member?.diet ?? EMPTY_DIET);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const toggle = (list: string[], item: string) =>
    list.some((x) => x.toLowerCase() === item.toLowerCase()) ? list.filter((x) => x.toLowerCase() !== item.toLowerCase()) : [...list, item];
  const otherCustom = diet.customAvoid.filter((c) => !AVOID_FOODS.some((f) => f.label.toLowerCase() === c.toLowerCase()));

  const addCustom = () => {
    const item = text.trim().replace(/\s+/g, ' ');
    if (!item) return;
    if (item.length > 40) return setError('Please keep each item under 40 characters.');
    if (!diet.customAvoid.some((c) => c.toLowerCase() === item.toLowerCase())) setDiet({ ...diet, customAvoid: [...diet.customAvoid, item] });
    setText('');
    setError(null);
  };

  const save = async () => {
    if (!name.trim()) return setError('Add a name so you can tell people apart.');
    await saveMember({ id: member?.id, name, diet });
    onDone();
  };

  const remove = () =>
    member &&
    confirmAction(`Remove ${member.name}?`, 'Their allergies and foods to avoid are deleted from this phone.', 'Remove', () => {
      void removeMember(member.id).then(onDone);
    });

  return (
    <View style={styles.editor}>
      <SectionHeading title={member ? `Edit ${member.name}` : 'Add a person'} colors={colors} />
      <Text style={[Type.label, { color: colors.text }]}>Name</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={MAX_NAME_LENGTH}
        placeholder="e.g. Sam"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Name"
        style={[styles.input, { color: colors.text, borderColor: colors.fieldLine }]}
      />

      <View style={styles.switchRow}>
        <Text style={[Type.body, styles.flex, { color: colors.text }]}>Vegetarian</Text>
        <Switch
          value={diet.vegetarian || diet.vegan}
          disabled={diet.vegan}
          onValueChange={(v) => setDiet({ ...diet, vegetarian: v })}
          trackColor={{ true: colors.primary }}
          accessibilityLabel="Vegetarian"
        />
      </View>
      <View style={styles.switchRow}>
        <Text style={[Type.body, styles.flex, { color: colors.text }]}>Vegan</Text>
        <Switch value={diet.vegan} onValueChange={(v) => setDiet({ ...diet, vegan: v })} trackColor={{ true: colors.primary }} accessibilityLabel="Vegan" />
      </View>

      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>Allergens</Text>
      <View style={styles.chips}>
        {ALLERGENS.map((a) => (
          <TasteChip key={a.tag} label={a.label} selected={diet.allergens.includes(a.tag)} onPress={() => setDiet({ ...diet, allergens: toggle(diet.allergens, a.tag) })} colors={colors} />
        ))}
      </View>

      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>Other foods to avoid</Text>
      <View style={styles.chips}>
        {AVOID_FOODS.map((f) => (
          <TasteChip
            key={f.label}
            label={f.label}
            selected={diet.customAvoid.some((c) => c.toLowerCase() === f.label.toLowerCase())}
            onPress={() => setDiet({ ...diet, customAvoid: toggle(diet.customAvoid, f.label) })}
            colors={colors}
          />
        ))}
        {otherCustom.map((c) => (
          <TasteChip key={c} label={c} selected onPress={() => setDiet({ ...diet, customAvoid: toggle(diet.customAvoid, c) })} colors={colors} />
        ))}
      </View>
      <View style={styles.addRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={addCustom}
          maxLength={40}
          placeholder="Add another food"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Add another food to avoid"
          style={[styles.input, styles.flex, { color: colors.text, borderColor: colors.fieldLine }]}
        />
        <ActionButton label="Add" variant="secondary" onPress={addCustom} disabled={!text.trim()} colors={colors} />
      </View>

      {error && (
        <Text accessibilityLiveRegion="polite" style={[Type.small, { color: colors.errorText }]}>
          {error}
        </Text>
      )}
      <ActionButton label="Save" variant="primary" onPress={save} colors={colors} />
      {member && <ActionButton label={`Remove ${member.name}`} variant="secondary" onPress={remove} colors={colors} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six },
  listCard: { paddingVertical: Spacing.one },
  editor: { gap: Spacing.three },
  input: { minHeight: 48, borderBottomWidth: 1.5, fontSize: 16, paddingHorizontal: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
