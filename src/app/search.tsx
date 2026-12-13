import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { cleanText } from '@/components/nutrition-facts';
import { ProductImage } from '@/components/product-image';
import { EmptyState, LoadingState, ScoreBadge, ScreenHeader, StatusIcon } from '@/components/ui';
import { TasteChip } from '@/components/taste-chip';
import { KIND_LABEL } from '@/components/product-insights';
import { usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAppPrefs } from '@/lib/app-prefs';
import { conflictsWithDiet, hasAvoidList, needsIngredientCheck } from '@/lib/diet';
import { typicalValuesFor } from '@/lib/alternatives';
import { getMacroyumScore } from '@/lib/macroyum-score';
import { foodKind, parseFoodKind, productPhotoUrl } from '@/lib/product-photo';
import { useScanHistory } from '@/lib/scan-history';
import { hasFeature } from '@/lib/features';
import { discardPickedPhoto } from '@/lib/food-photos';
import { PHOTO_RECOGNITION_CONFIGURED, recognizeFood, type RecognitionResult } from '@/lib/food-recognition';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LookupError, lookupProducts, searchByName, type LookupErrorKind, type OffProduct } from '@/lib/open-food-facts';
import { imageLookupFor, savedImageLookup } from '@/lib/food-image-store';
import { foodKey, useFoodLog, type FoodLog } from '@/lib/food-log';
import { addMealItem } from '@/lib/meal-draft';
import { dedupeProducts } from '@/lib/product-quality';

type SearchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; kind: LookupErrorKind }
  | { status: 'done'; query: string; products: OffProduct[]; loaded: Set<string>; total: number; totalIsExact: boolean; page: number; pageCount: number; loadingMore: boolean };

/** Find a food by name in Open Food Facts, then open the same details screen used after scanning. */
export default function SearchScreen() {
  const router = useRouter();
  const colors = usePalette();
  const params = useLocalSearchParams<{ q?: string; mode?: string }>();
  // mode=log: the "Log food" picker — results and recent scans open the log screen instead of product details.
  // mode=meal: picking an ingredient for a home-cooked meal — a tap adds it to the meal and goes back.
  const logging = params.mode === 'log';
  const forMeal = params.mode === 'meal';
  const picking = logging || forMeal;
  const history = useScanHistory();
  const foodLog = useFoodLog();
  // Different foods logged most recently (logs come newest first), to log again in one tap.
  const recentLogs: FoodLog[] = [];
  if (logging && foodLog.status === 'ready') {
    const seen = new Set<string>();
    for (const l of foodLog.logs) {
      if (recentLogs.length >= 5) break;
      if (!seen.has(foodKey(l))) recentLogs.push(l);
      seen.add(foodKey(l));
    }
  }
  const [showAll, setShowAll] = useState(false);
  const [estGrams, setEstGrams] = useState<number | undefined>(undefined);
  const recent = picking ? history.records.filter((r) => r.status === 'found').filter((r, i, all) => all.findIndex((x) => x.barcode === r.barcode) === i).slice(0, 6) : [];
  const [text, setText] = useState(typeof params.q === 'string' ? params.q : '');
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const diet = useAppPrefs().prefs.diet;
  const avoiding = hasAvoidList(diet);
  // Re-render cards on return from a product, whose details may have filled in typical values.
  const [focusCount, setFocusCount] = useState(0);
  useFocusEffect(useCallback(() => setFocusCount((n) => n + 1), []));

  useEffect(() => () => controller.current?.abort(), []);

  // Log mode: an optional photo of the food. Only kept on this phone, and deleted when leaving this screen
  // (the log screen copies it first if the user chooses to keep it).
  const [photo, setPhoto] = useState<{ uri: string; recognition?: RecognitionResult | 'loading' } | null>(null);
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);
  const photoRef = useRef<string | undefined>(undefined);
  photoRef.current = photo?.uri;
  useEffect(() => () => discardPickedPhoto(photoRef.current), []);

  const pickPhoto = async (source: 'camera' | 'library') => {
    setPhotoMessage(null);
    try {
      if (source === 'camera') {
        // Camera permission is asked only now, when the user taps "Take photo".
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhotoMessage('Camera access is off for this app. You can allow it in your phone’s Settings, choose a photo instead, or just search below.');
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, exif: false };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets[0]) return;
      discardPickedPhoto(photo?.uri);
      const uri = result.assets[0].uri;
      // Nothing is sent yet: recognition runs only when the user taps "Identify this food".
      setPhoto({ uri, recognition: PHOTO_RECOGNITION_CONFIGURED ? undefined : { status: 'not_configured' } });
    } catch {
      setPhotoMessage('Couldn’t open the camera or photos. You can still search below.');
    }
  };

  const identify = async () => {
    const uri = photo?.uri;
    if (!uri) return;
    setPhoto({ uri, recognition: 'loading' });
    const recognition = await recognizeFood(uri);
    setPhoto((p) => (p?.uri === uri ? { uri, recognition } : p));
  };

  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const searchInstead = () => inputRef.current?.focus();

  const removePhoto = () => {
    discardPickedPhoto(photo?.uri);
    setPhoto(null);
  };

  // Searches run when the user taps Search (not on every keystroke) to stay within Open Food Facts' rate limits.
  const runSearch = async (page = 1, override?: string) => {
    if (override !== undefined) setText(override);
    const query = (override ?? text).trim();
    if (!query) return;
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    if (page === 1) setState({ status: 'loading' });
    else if (state.status === 'done') setState({ ...state, loadingMore: true });
    try {
      const result = await searchByName(query, page, c.signal);
      if (c.signal.aborted) return;
      // The name search returns only names and images: load the same full product data the details
      // screen uses (cached, so opening a result doesn't fetch it again). Results that can't be loaded
      // keep no ingredient data, so with an avoid list they show "Check ingredients" — never as safe.
      const full = await lookupProducts(result.products.map((p) => p.code ?? ''), c.signal);
      if (c.signal.aborted) return;
      const products = result.products.map((p) => full.get(p.code ?? '') ?? p);
      setState((prev) => ({
        status: 'done',
        query,
        products: page === 1 || prev.status !== 'done' ? products : [...prev.products, ...products],
        loaded: new Set([...(page === 1 || prev.status !== 'done' ? [] : prev.loaded), ...full.keys()]),
        total: result.total,
        totalIsExact: result.totalIsExact,
        page,
        pageCount: result.pageCount,
        loadingMore: false,
      }));
    } catch (error) {
      if (c.signal.aborted) return;
      setState({ status: 'error', kind: error instanceof LookupError ? error.kind : 'server' });
    }
  };

  // Opened from the Home search field with a query: run it once straight away.
  const initialQuery = typeof params.q === 'string' ? params.q.trim() : '';
  useEffect(() => {
    if (initialQuery) void runSearch(1, initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on first open
  }, []);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));
  const openProduct = (code: string, name?: string) => {
    if (forMeal) {
      addMealItem({ barcode: code, name: name ?? 'Name not listed' });
      return goBack();
    }
    if (!logging) return router.push({ pathname: '/product/[barcode]', params: { barcode: code } });
    const p: Record<string, string> = { barcode: code };
    if (photo) p.photo = photo.uri;
    if (photo && estGrams) p.estGrams = String(estGrams);
    router.push({ pathname: '/log-food', params: p });
  };
  const query = state.status === 'done' ? state.query : text.trim();
  // A food the database doesn't have: the user's own entry (log mode) or ingredient (meal mode), clearly labelled as theirs.
  const addOwn = () => {
    if (forMeal) {
      if (query) addMealItem({ barcode: '', name: query });
      return goBack();
    }
    router.push({ pathname: '/log-food', params: { custom: '1', name: query } });
  };
  const ownLabel = forMeal ? (query ? `Add “${query.slice(0, 30)}” as your own ingredient` : 'Add your own ingredient') : 'Add your own entry';
  const logProduct = (code: string) => router.push({ pathname: '/log-food', params: { barcode: code } });
  const openScanner = () => router.push('/scan');

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.inner}>
        <ScreenHeader
          title={forMeal ? 'Add an ingredient' : logging ? 'Log food' : 'Search foods'}
          subtitle={forMeal ? 'Pick it, then set the amount on the meal' : logging ? 'Logging is optional' : 'Packaged foods, fresh foods and ingredients'}
          onBack={goBack}
          colors={colors}
        />

        <View style={styles.searchRow}>
          <View style={[styles.field, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={18} tintColor={colors.textSecondary} />
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={setText}
              onSubmitEditing={() => void runSearch()}
              placeholder="Search any food or product"
              placeholderTextColor={colors.textSecondary}
              returnKeyType="search"
              autoFocus
              autoCorrect={false}
              clearButtonMode="while-editing"
              accessibilityLabel="Search any food or product"
              style={[styles.input, { color: colors.text }]}
            />
          </View>
          <ActionButton
            label="Search"
            variant="primary"
            onPress={() => void runSearch()}
            disabled={!text.trim() || state.status === 'loading'}
            colors={colors}
          />
        </View>

        {logging && hasFeature('photoLogging') && (
          <PhotoStep
            photo={photo}
            message={photoMessage}
            onTake={() => void pickPhoto('camera')}
            onChoose={() => void pickPhoto('library')}
            onRemove={removePhoto}
            onIdentify={() => void identify()}
            onConfirm={(name, grams) => {
              setEstGrams(grams);
              void runSearch(1, name);
            }}
            onSearchInstead={searchInstead}
            colors={colors}
          />
        )}

        {state.status === 'idle' && picking && (
          <ScrollView style={styles.recentScroll} contentContainerStyle={styles.recent} keyboardShouldPersistTaps="handled">
            <Text style={[styles.body, { color: colors.text }]}>
              {forMeal
                ? 'Search for an ingredient — packaged or fresh, like “olive oil” or “carrot” — or pick a recent scan.'
                : 'Find what you ate by name, or tap something you’ve had before. Logging is optional.'}
            </Text>
            {recentLogs.length > 0 && (
              <Text accessibilityRole="header" style={[styles.recentHeading, { color: colors.text }]}>
                Log again
              </Text>
            )}
            {recentLogs.map((l) => (
              <Pressable
                key={l.id}
                onPress={() => router.push({ pathname: '/log-food', params: { again: l.id } })}
                accessibilityRole="button"
                accessibilityLabel={`Log ${l.name} again`}
                accessibilityHint="Opens Log food with the same food and amount as last time"
                style={({ pressed }) => [styles.recentRow, { backgroundColor: colors.card, borderColor: colors.cardBorder }, pressed && styles.pressed]}>
                <ProductImage url={l.imageUrl} kind={parseFoodKind(l.foodKind)} name={l.name} lookup={l.barcode ? savedImageLookup(l.barcode, l.name, l.brand, l.category) : undefined} size="small" style={styles.recentThumb} background={colors.chip} tint={colors.textSecondary} />
                <View style={styles.rowText}>
                  <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>{l.name}</Text>
                  <Text style={[styles.small, { color: colors.textSecondary }]} numberOfLines={1}>
                    {l.source === 'meal' ? 'Home-cooked meal' : l.source === 'custom' ? 'Your entry' : l.brand ?? 'Logged before'}
                  </Text>
                </View>
                <SymbolView name={{ ios: 'plus.circle.fill', android: 'add_circle', web: 'add_circle' }} size={22} tintColor={colors.primary} />
              </Pressable>
            ))}
            {recent.length > 0 && (
              <Text accessibilityRole="header" style={[styles.recentHeading, { color: colors.text }]}>
                Recently scanned
              </Text>
            )}
            {recent.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => openProduct(r.barcode, r.name)}
                accessibilityRole="button"
                accessibilityLabel={`${forMeal ? 'Add' : 'Log'} ${r.name ?? 'scanned product'}`}
                style={({ pressed }) => [styles.recentRow, { backgroundColor: colors.card, borderColor: colors.cardBorder }, pressed && styles.pressed]}>
                <ProductImage url={r.imageUrl} kind={parseFoodKind(r.foodKind)} name={r.name} lookup={savedImageLookup(r.barcode, r.name, r.brand)} size="small" style={styles.recentThumb} background={colors.chip} tint={colors.textSecondary} />
                <View style={styles.rowText}>
                  <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>{r.name ?? 'Name not listed'}</Text>
                  {r.brand && <Text style={[styles.small, { color: colors.textSecondary }]} numberOfLines={1}>{r.brand}</Text>}
                </View>
                <SymbolView name={{ ios: 'plus.circle.fill', android: 'add_circle', web: 'add_circle' }} size={22} tintColor={colors.primary} />
              </Pressable>
            ))}
          </ScrollView>
        )}

        {state.status === 'idle' && !picking && (
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Type a product or food name, such as “oat milk”, “rice” or a brand, then tap Search. Results come from
            Open Food Facts, a free database of millions of foods added by volunteers. It covers mostly packaged
            foods and some fresh foods, so it won’t have every food.
          </Text>
        )}

        {state.status === 'loading' && <LoadingState label="Searching Open Food Facts…" colors={colors} />}

        {state.status === 'error' && (
          <EmptyState
            icon={{ ios: 'wifi.exclamationmark', android: 'wifi_off', web: 'wifi_off' }}
            tone="error"
            title="Couldn’t search right now"
            body={errorText(state.kind)}
            colors={colors}>
            <ActionButton label="Try again" variant="primary" onPress={() => void runSearch()} colors={colors} />
          </EmptyState>
        )}

        {state.status === 'done' && state.products.length === 0 && (
          <EmptyState
            icon={{ ios: 'magnifyingglass', android: 'search_off', web: 'search_off' }}
            title={`No foods found for “${state.query}”`}
            body={
              picking
                ? 'Try another spelling, a shorter or more general name (“yogurt” instead of a brand), or scan the barcode. If it still isn’t there, add it yourself: it’s saved with its name and amount only, marked as your entry, with no nutrition data.'
                : 'Try another spelling, a shorter or more general name (“yogurt” instead of a brand), or the brand. If you have the package, scanning its barcode is the most reliable way to find it.'
            }
            colors={colors}>
            {picking && <ActionButton label={ownLabel} variant="primary" onPress={addOwn} colors={colors} />}
            <ActionButton label="Scan a barcode" variant="secondary" onPress={openScanner} colors={colors} />
          </EmptyState>
        )}

        {state.status === 'done' && state.products.length > 0 && (
          <FlatList
            data={(showAll ? state.products : dedupeProducts(state.products).products).filter((p) => !conflictsWithDiet(p, diet))}
            extraData={focusCount}
            keyExtractor={(p, i) => `${p.code}-${i}`}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.list}
            ListHeaderComponent={
              <Text style={[styles.small, { color: colors.textSecondary }]}>
                {state.totalIsExact ? state.total.toLocaleString() : `${state.total.toLocaleString()}+`}{' '}
                {state.total === 1 ? 'match' : 'matches'} in Open Food Facts, best name matches first. Details can be
                incomplete — tap a food to see what’s listed.
                <DuplicateNote products={state.products} showAll={showAll} onToggle={() => setShowAll((v) => !v)} colors={colors} />
                {avoiding && <AvoidNote products={state.products} colors={colors} />}
              </Text>
            }
            ListEmptyComponent={
              <Text style={[styles.body, { color: colors.text }]}>
                Every result so far contains something on your avoid list, so none are shown. Try other words, or scan
                a barcode to check a specific product.
              </Text>
            }
            renderItem={({ item }) => (
              <ResultRow
                product={item}
                loaded={state.loaded.has(item.code ?? '')}
                onLog={!logging && hasFeature('foodLogging') && item.code ? () => logProduct(item.code!) : undefined}
                checkIngredients={avoiding && needsIngredientCheck(item, diet)}
                colors={colors}
                onPress={() => item.code && openProduct(item.code, cleanText(item.product_name) ?? cleanText(item.product_name_en))}
              />
            )}
            ListFooterComponent={
              <View style={styles.footer}>
                {state.page < state.pageCount && (
                  <ActionButton
                    label="Show more results"
                    variant="secondary"
                    onPress={() => void runSearch(state.page + 1)}
                    loading={state.loadingMore}
                    colors={colors}
                  />
                )}
                <Text style={[styles.small, styles.centerText, { color: colors.textSecondary }]}>Not what you’re looking for?</Text>
                <ActionButton label="Scan a barcode instead" variant="secondary" onPress={openScanner} colors={colors} />
                {picking && <ActionButton label={ownLabel} variant="secondary" onPress={addOwn} colors={colors} />}
              </View>
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}

/** Repeated listings of the same product (same name, brand and size) are shown once; the user can see them all. */
function DuplicateNote({ products, showAll, onToggle, colors }: { products: OffProduct[]; showAll: boolean; onToggle: () => void; colors: PaletteColors }) {
  const hidden = dedupeProducts(products).hidden;
  if (hidden === 0) return null;
  return (
    <Text style={{ color: colors.textSecondary }}>
      {showAll ? ` Showing every listing, including ${hidden} repeated.` : ` ${hidden} repeated ${hidden === 1 ? 'listing' : 'listings'} of the same product hidden.`}{' '}
      <Text onPress={onToggle} accessibilityRole="button" style={{ color: colors.brandText, fontWeight: '600', textDecorationLine: 'underline' }}>
        {showAll ? 'Hide repeats' : 'Show all'}
      </Text>
    </Text>
  );
}

/** How many results the avoid list hid, and what "Check ingredients" means. */
function AvoidNote({ products, colors }: { products: OffProduct[]; colors: PaletteColors }) {
  const diet = useAppPrefs().prefs.diet;
  const hidden = products.filter((p) => conflictsWithDiet(p, diet)).length;
  return (
    <Text style={{ color: colors.textSecondary }}>
      {'\n\n'}
      {hidden > 0
        ? `${hidden} ${hidden === 1 ? 'result is' : 'results are'} hidden because ${hidden === 1 ? 'it contains' : 'they contain'} something on your avoid list. `
        : 'Results are checked against your avoid list. '}
      “Check ingredients” means the information is missing or says “may contain” — open the product to review it.
      Ingredients can change, so always check the package label.
    </Text>
  );
}

function ResultRow({
  product,
  loaded,
  onLog,
  checkIngredients,
  colors,
  onPress,
}: {
  product: OffProduct;
  loaded: boolean;
  onLog?: () => void;
  checkIngredients: boolean;
  colors: PaletteColors;
  onPress: () => void;
}) {
  const name = cleanText(product.product_name) ?? cleanText(product.product_name_en);
  const brand = cleanText(product.brands);
  const quantity = cleanText(product.quantity);
  // Same function, data and typical values as the details screen, so the numbers match.
  const score = loaded ? getMacroyumScore(product, typicalValuesFor(product.code ?? '')) : undefined;
  const ranged = !!score && score.min !== score.max;
  const scoreText = score
    ? `${KIND_LABEL[score.kind]} · ${score.confidence} confidence${score.missing.length > 0 ? ` · Not listed: ${score.missing.join(', ')}` : ''}`
    : 'Nutrition data couldn’t be loaded — open for details';
  const details = [brand ?? 'Brand not listed', quantity].filter(Boolean).join(' · ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name ?? 'Name not listed'}. ${details}. ${score ? `Macroyum score ${score.score} out of 100${ranged ? `, likely between ${score.min} and ${score.max}` : ''}. ${scoreText}` : scoreText}${checkIngredients ? '. Check ingredients' : ''}`}
      accessibilityHint="Opens this food"
      style={({ pressed }) => [styles.row, { backgroundColor: colors.card, borderColor: colors.cardBorder }, pressed && styles.pressed]}>
      <ProductImage
        url={productPhotoUrl(product, 'small')}
        kind={foodKind(product)}
        lookup={imageLookupFor(product)}
        name={name}
        size="small"
        style={styles.thumb}
        background={colors.chip}
        tint={colors.textSecondary}
      />
      <View style={styles.rowText}>
        <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={2}>
          {name ?? 'Name not listed'}
        </Text>
        <Text style={[styles.small, { color: colors.textSecondary }]} numberOfLines={1}>
          {details}
        </Text>
        <Text style={[styles.small, { color: colors.textSecondary }]} numberOfLines={2}>
          {scoreText}
        </Text>
        {checkIngredients && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><StatusIcon status="caution" color={colors.errorText} size={13} /><Text style={[styles.small, styles.check, { color: colors.errorText }]}>Check ingredients</Text></View>}
        {onLog && (
          <Pressable
            onPress={onLog}
            accessibilityRole="button"
            accessibilityLabel={`Log ${name ?? 'this food'} as eaten`}
            hitSlop={6}
            style={({ pressed }) => [styles.logButton, { borderColor: colors.primary, alignSelf: 'flex-start', marginTop: 4 }, pressed && styles.pressed]}>
            <Text style={[styles.logButtonText, { color: colors.primary }]}>+ Log food</Text>
          </Pressable>
        )}
      </View>
      {score && <ScoreBadge score={score.score} approximate={ranged} calculated={score.kind === 'calculated'} colors={colors} />}
    </Pressable>
  );
}

/**
 * Log mode: take or choose a photo, get a suggested food name (when recognition is set up), and
 * confirm or correct it before searching for the exact product. Manual search is always below.
 */
function PhotoStep({
  photo,
  message,
  onTake,
  onChoose,
  onRemove,
  onIdentify,
  onConfirm,
  onSearchInstead,
  colors,
}: {
  photo: { uri: string; recognition?: RecognitionResult | 'loading' } | null;
  message: string | null;
  onTake: () => void;
  onChoose: () => void;
  onRemove: () => void;
  onIdentify: () => void;
  onConfirm: (name: string, grams?: number) => void;
  onSearchInstead: () => void;
  colors: PaletteColors;
}) {
  const r = photo?.recognition;
  const suggestions = r && r !== 'loading' && r.status === 'suggestions' ? r.items : [];
  const [chosen, setChosen] = useState(0);
  const [name, setName] = useState('');
  // The portion estimate is only a starting point the user opts into; it's shown again, marked, on the log screen.
  const [useGrams, setUseGrams] = useState(true);
  // A new set of suggestions starts from the most likely one.
  useEffect(() => {
    setChosen(0);
    setName(suggestions[0]?.name ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r]);

  const setupBadge = (
    <View style={[styles.badge, { backgroundColor: colors.chip }]}>
      <Text style={[styles.badgeText, { color: colors.text }]}>Recognition setup required</Text>
    </View>
  );

  return (
    <View style={[styles.photoStep, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
      {!photo ? (
        <>
          <View style={styles.photoButtons}>
            <ActionButton label="Take photo" variant="secondary" onPress={onTake} colors={colors} />
            <ActionButton label="Choose photo" variant="secondary" onPress={onChoose} colors={colors} />
          </View>
          {!PHOTO_RECOGNITION_CONFIGURED && setupBadge}
          <Text style={[styles.small, { color: colors.textSecondary }]}>
            {PHOTO_RECOGNITION_CONFIGURED
              ? 'Optional. A photo can suggest the food’s name; you confirm it and pick the exact product before anything is saved.'
              : 'Optional. Photo recognition isn’t connected yet, so a photo stays on this phone and you search for the food below.'}
          </Text>
        </>
      ) : (
        <>
          <View style={styles.photoRow}>
            <Image source={{ uri: photo.uri }} style={styles.photoPreview} contentFit="cover" accessibilityLabel="Your food photo" />
            <View style={styles.rowText}>
              {r === undefined && (
                <>
                  <ActionButton label="Identify this food" variant="primary" onPress={onIdentify} colors={colors} />
                  <Text style={[styles.small, { color: colors.textSecondary }]}>
                    Sends this photo to Macroyum’s recognition service to suggest a name. It isn’t stored there.
                  </Text>
                </>
              )}
              {r === 'loading' && (
                <View style={styles.photoRow} accessible accessibilityLabel="Identifying food">
                  <ActivityIndicator color={colors.primary} />
                  <Text style={[styles.small, { color: colors.text }]}>Identifying food…</Text>
                </View>
              )}
              {r !== undefined && r !== 'loading' && r.status === 'not_configured' && (
                <>
                  {setupBadge}
                  <Text style={[styles.small, { color: colors.text }]}>
                    This photo wasn’t sent anywhere. Search for what’s in it below.
                  </Text>
                </>
              )}
              {r !== undefined && r !== 'loading' && r.status === 'uncertain' && (
                <Text style={[styles.small, { color: colors.text }]} accessibilityLiveRegion="polite">
                  Couldn’t identify this food. Search for it below instead.
                </Text>
              )}
              {r !== undefined && r !== 'loading' && r.status === 'failed' && (
                <Text style={[styles.small, { color: colors.errorText }]} accessibilityLiveRegion="polite">
                  {`${r.message} You can try again or search below.`}
                </Text>
              )}
              {suggestions.length > 0 && (
                <Text accessibilityRole="header" style={[styles.rowName, { color: colors.text }]}>Is this the right food?</Text>
              )}
            </View>
          </View>

          {suggestions.length > 0 && (
            <>
              {suggestions.length > 1 && (
                <>
                  <Text style={[styles.small, { color: colors.text }]}>This photo may show more than one food. Which one did you eat?</Text>
                  <View style={styles.photoButtons}>
                    {suggestions.map((sug, i) => (
                      <TasteChip
                        key={sug.name}
                        label={sug.name}
                        selected={i === chosen}
                        onPress={() => {
                          setChosen(i);
                          setName(sug.name);
                        }}
                        colors={colors}
                      />
                    ))}
                  </View>
                </>
              )}
              <Text style={[styles.small, { color: colors.textSecondary }]}>Suggested name — edit it if it’s not quite right:</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                maxLength={60}
                accessibilityLabel="Suggested food name"
                style={[styles.nameInput, { color: colors.text, borderColor: colors.cardBorder, backgroundColor: colors.background }]}
              />
              {suggestions[chosen]?.grams !== undefined && (
                <View style={styles.switchRow}>
                  <Text style={[styles.small, styles.flexShrink, { color: colors.text }]}>
                    {`Estimated portion: about ${suggestions[chosen].grams} g. Use it as a starting amount?`}
                  </Text>
                  <Switch value={useGrams} onValueChange={setUseGrams} accessibilityLabel={`Use the estimated portion of about ${suggestions[chosen].grams} grams`} />
                </View>
              )}
              <View style={styles.photoButtons}>
                <ActionButton label="Yes, find it" variant="primary" onPress={() => name.trim() && onConfirm(name.trim(), useGrams ? suggestions[chosen]?.grams : undefined)} disabled={!name.trim()} colors={colors} />
                <ActionButton label="Search instead" variant="secondary" onPress={onSearchInstead} colors={colors} />
              </View>
              <Text style={[styles.small, { color: colors.textSecondary }]}>
                A suggestion only. Next you pick the exact product; its details and nutrition come from the food database,
                not the photo. You can change the amount before saving. Nothing is logged until you confirm.
              </Text>
            </>
          )}

          <View style={styles.photoButtons}>
            {r !== undefined && r !== 'loading' && r.status === 'failed' && (
              <ActionButton label="Try again" variant="secondary" onPress={onIdentify} colors={colors} />
            )}
            {(r === undefined || (r !== 'loading' && r.status !== 'suggestions')) && (
              <ActionButton label="Search instead" variant="secondary" onPress={onSearchInstead} colors={colors} />
            )}
          </View>
          <Pressable onPress={onRemove} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.small, styles.link, { color: colors.primary }]}>Remove photo</Text>
          </Pressable>
        </>
      )}
      {message && <Text style={[styles.small, { color: colors.errorText }]}>{message}</Text>}
    </View>
  );
}

function errorText(kind: LookupErrorKind): string {
  switch (kind) {
    case 'offline':
      return 'We couldn’t reach Open Food Facts. Check your internet connection and try again.';
    case 'timeout':
      return 'Open Food Facts didn’t answer in time. Try again in a moment.';
    case 'rate_limited':
      return 'That’s a lot of searches in a short time. Wait a minute, then try again.';
    default:
      return 'Open Food Facts sent an unexpected response. Try again, or try different words.';
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  inner: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.four, gap: Spacing.three },
  searchRow: { gap: Spacing.two },
  field: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52, borderRadius: 16, borderWidth: 1.5, paddingHorizontal: Spacing.three },
  input: { flex: 1, fontSize: 17, paddingVertical: Spacing.two },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  centerText: { textAlign: 'center' },
  list: { gap: Spacing.two, paddingBottom: Spacing.six },
  footer: { gap: Spacing.two, paddingTop: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 18, borderWidth: 1 },
  thumb: { width: 56, height: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  rowText: { flex: 1, gap: 2 },
  rowName: { fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.85 },
  recent: { gap: Spacing.two, paddingBottom: Spacing.four },
  recentScroll: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flexShrink: { flexShrink: 1 },
  photoStep: { gap: Spacing.two, padding: Spacing.three, borderRadius: 16, borderWidth: 1 },
  photoButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  photoPreview: { width: 72, height: 72, borderRadius: 12 },
  link: { fontWeight: '600' },
  badge: { alignSelf: 'flex-start', paddingHorizontal: Spacing.two, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 13, fontWeight: '700' },
  nameInput: { minHeight: 46, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: Spacing.three, fontSize: 16 },
  logButton: { paddingHorizontal: Spacing.three, minHeight: 36, borderRadius: 18, borderWidth: 1.5, justifyContent: 'center' },
  logButtonText: { fontSize: 14, fontWeight: '700' },
  recentHeading: { fontSize: 18, fontWeight: '700', marginTop: Spacing.two },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.two, borderRadius: 16, borderWidth: 1 },
  recentThumb: { width: 44, height: 44, borderRadius: 10 },
  check: { fontWeight: '600' },
});
