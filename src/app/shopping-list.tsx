import { type Href, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { rowA11yActions, showRowMenu, SwipeRow, type RowAction } from '@/components/swipe-row';
import { EmptyState, LoadingState, PressableScale, ScreenHeader } from '@/components/ui';
import { type PaletteColors, Type, usePalette } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { confirmAction } from '@/lib/confirm';
import { addItem, clearDone, type ListItem, MAX_ITEM_NAME, MAX_ITEMS, removeItem, setDone, useShoppingList } from '@/lib/shopping-list';

/** Shopping list on this phone. Products added from a product page are ticked off when you scan them. */
export default function ShoppingListScreen() {
  const router = useRouter();
  const colors = usePalette();
  const list = useShoppingList();
  const [text, setText] = useState('');
  const items = list.value.items;
  const open = items.filter((i) => !i.done);
  const ticked = items.filter((i) => i.done);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));

  const add = () => {
    if (!text.trim()) return;
    void addItem(text);
    setText('');
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.inner}>
          <ScreenHeader
            title="Shopping list"
            subtitle={list.status === 'ready' && items.length ? `${open.length} to get · ${ticked.length} ticked` : 'Scan an item on the list to tick it off'}
            onBack={back}
            colors={colors}
          />
          <View style={styles.addRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              onSubmitEditing={add}
              maxLength={MAX_ITEM_NAME}
              placeholder="Add an item, e.g. oat milk"
              placeholderTextColor={colors.textSecondary}
              returnKeyType="done"
              accessibilityLabel="Add an item to the shopping list"
              style={[styles.input, { color: colors.text, borderColor: colors.fieldLine }]}
            />
            <ActionButton label="Add" variant="secondary" onPress={add} disabled={!text.trim() || items.length >= MAX_ITEMS} colors={colors} />
          </View>
        </View>

        {list.status === 'loading' && <LoadingState label="Loading your list…" colors={colors} />}
        {list.status === 'error' && (
          <EmptyState
            icon={{ ios: 'exclamationmark.triangle', android: 'error', web: 'error' }}
            tone="error"
            title="Couldn’t load your list"
            body="It couldn’t be read from this phone right now. Close this screen and open it again."
            colors={colors}
          />
        )}
        {list.status === 'ready' && items.length === 0 && (
          <EmptyState
            icon={{ ios: 'checklist', android: 'checklist', web: 'checklist' }}
            title="Your list is empty"
            body="Type an item above, or tap “Add to list” on any product page. In the store, scanning a product that’s on your list ticks it off."
            colors={colors}
          />
        )}
        {list.status === 'ready' && items.length > 0 && (
          <FlatList
            data={[...open, ...ticked]}
            keyExtractor={(i) => i.id}
            renderItem={({ item }) => <Row item={item} colors={colors} />}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            ListFooterComponent={
              <View style={styles.footer}>
                {ticked.length > 0 && (
                  <ActionButton
                    label="Clear ticked items"
                    variant="secondary"
                    colors={colors}
                    onPress={() =>
                      confirmAction('Clear ticked items?', `${ticked.length} ticked ${ticked.length === 1 ? 'item is' : 'items are'} removed from the list.`, 'Clear', () => void clearDone())
                    }
                  />
                )}
                {list.saveFailed && (
                  <Text style={[Type.small, { color: colors.errorText }]}>The latest change couldn’t be saved on this phone. It works until the app closes.</Text>
                )}
                <Text style={[Type.small, { color: colors.textSecondary }]}>Kept on this phone. Swipe left on an item to delete it.</Text>
              </View>
            }
          />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Row({ item, colors }: { item: ListItem; colors: PaletteColors }) {
  const toggle = () => void setDone(item.id, !item.done);
  const actions: RowAction[] = [
    { label: item.done ? 'Untick' : 'Tick off', icon: { ios: 'checkmark', android: 'check', web: 'check' }, onPress: toggle },
    { label: 'Delete', icon: { ios: 'trash', android: 'delete', web: 'delete' }, onPress: () => void removeItem(item.id), destructive: true },
  ];
  return (
    <SwipeRow right={actions[1]} colors={colors}>
      <PressableScale
        onPress={toggle}
        onLongPress={() => showRowMenu(item.name, actions)}
        haptic="select"
        scaleTo={0.98}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.done }}
        accessibilityLabel={item.barcode ? `${item.name}, ticks off when scanned` : item.name}
        {...rowA11yActions(actions)}
        style={[styles.row, { backgroundColor: colors.background }]}>
        <View style={[styles.box, item.done ? { backgroundColor: colors.primary, borderColor: colors.primary } : { borderColor: colors.fieldLine }]}>
          {item.done && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} weight="bold" tintColor={colors.onPrimary} />}
        </View>
        <View style={styles.flex}>
          <Text style={[Type.body, { color: item.done ? colors.textSecondary : colors.text, textDecorationLine: item.done ? 'line-through' : 'none' }]}>{item.name}</Text>
          {item.barcode && !item.done && <Text style={[Type.small, { color: colors.textSecondary }]}>Ticks off when you scan it</Text>}
        </View>
        {item.barcode && <SymbolView name={{ ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' }} size={18} tintColor={colors.brandText} />}
      </PressableScale>
    </SwipeRow>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.two },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: { flex: 1, minHeight: 48, borderBottomWidth: 1.5, fontSize: 16, paddingHorizontal: 2 },
  list: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.three, paddingBottom: Spacing.six },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, paddingHorizontal: Spacing.two, borderRadius: 14 },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  footer: { gap: Spacing.three, paddingTop: Spacing.three, paddingHorizontal: Spacing.two },
});
