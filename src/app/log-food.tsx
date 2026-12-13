import { Image } from 'expo-image';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { AuthLayout, authStyles, Notice } from '@/components/auth-ui';
import { cleanText } from '@/components/nutrition-facts';
import { PortionPicker } from '@/components/portion-picker';
import { ProductImage } from '@/components/product-image';
import { LoadingState } from '@/components/ui';
import { TasteChip } from '@/components/taste-chip';
import { Type, usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { useAppPrefs } from '@/lib/app-prefs';
import { dietFlags, hasAvoidList } from '@/lib/diet';
import { imageLookupFor, savedImageLookup } from '@/lib/food-image-store';
import {
  addCustomLog,
  addLog,
  addLogLike,
  addMealLog,
  newLogId,
  SaveError,
  deleteLog,
  MAX_NOTE_LENGTH,
  portionText,
  updateLog,
  useFoodLog,
  type MealItem,
  type Portion,
  type PortionUnit,
} from '@/lib/food-log';
import { keepPhoto, keptPhotoUri } from '@/lib/food-photos';
import { getMealDraft } from '@/lib/meal-draft';
import { lookupProduct, type OffProduct } from '@/lib/open-food-facts';
import { energyFor, portionUnits } from '@/lib/portions';
import { foodKind, parseFoodKind, productPhotoUrl } from '@/lib/product-photo';

const STEP_MINUTES = 15;

type Target =
  | { kind: 'product'; barcode: string }
  | { kind: 'custom'; name: string }
  | { kind: 'meal'; name: string; items: MealItem[] };

/**
 * Confirm and save a food log, or correct / delete one (id=…). What is logged:
 *  barcode=…            a product (from search, a scan or its details; photo=… and estGrams=… from the photo step)
 *  again=<logId>        the same food as an earlier log, with its amount filled in
 *  custom=1&name=…      the user's own entry, for a food the database doesn't have
 *  meal=draft | <id>    a home-cooked meal being built, or a saved one
 * Nothing is saved until the user taps "Log it".
 */
export default function LogFoodScreen() {
  const router = useRouter();
  const colors = usePalette();
  const params = useLocalSearchParams<{ barcode?: string; id?: string; photo?: string; estGrams?: string; again?: string; custom?: string; name?: string; meal?: string }>();
  const log = useFoodLog();
  const diet = useAppPrefs().prefs.diet;
  const ready = log.status === 'ready' ? log : null;
  const existing = ready && params.id ? ready.logs.find((l) => l.id === params.id) : undefined;
  const again = ready && params.again ? ready.logs.find((l) => l.id === params.again) : undefined;
  const source = existing ?? again;
  const pickedPhoto = typeof params.photo === 'string' && params.photo ? params.photo : undefined;

  const target: Target | null | 'waiting' = useMemo(() => {
    if (source) {
      if (source.source === 'meal') return { kind: 'meal', name: source.name, items: source.items ?? [] };
      if (source.source === 'custom') return { kind: 'custom', name: source.name };
      return { kind: 'product', barcode: source.barcode };
    }
    if (params.id || params.again) return ready ? null : 'waiting';
    if (params.meal === 'draft') {
      const d = getMealDraft();
      return d.items.length ? { kind: 'meal', name: d.name.trim() || 'Home-cooked meal', items: d.items } : null;
    }
    if (params.meal) {
      if (!ready) return 'waiting';
      const saved = ready.meals.find((m) => m.id === params.meal);
      return saved ? { kind: 'meal', name: saved.name, items: saved.items } : null;
    }
    if (params.custom) return { kind: 'custom', name: typeof params.name === 'string' ? params.name : '' };
    if (params.barcode) return { kind: 'product', barcode: params.barcode };
    return null;
  }, [source, ready, params.id, params.again, params.meal, params.custom, params.name, params.barcode]);

  const t = target && target !== 'waiting' ? target : null;
  const barcode = t?.kind === 'product' ? t.barcode : '';
  const [product, setProduct] = useState<OffProduct | null | 'loading'>('loading');
  const [when, setWhen] = useState(() => roundDown(new Date()));
  const [portion, setPortion] = useState<Portion | undefined>(undefined);
  const [estimated, setEstimated] = useState(false);
  const [note, setNote] = useState('');
  const [customName, setCustomName] = useState('');
  const [items, setItems] = useState<MealItem[]>([]);
  const [keep, setKeep] = useState(false);
  const [initialised, setInitialised] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Blocks a second tap before React re-renders the disabled button.
  const saving = useRef(false);
  // One id per new entry, so "Try again" after a timeout rewrites it instead of adding a duplicate.
  const newId = useRef<string | null>(null);

  // Load the product (cached when it came from search, a scan or the details screen).
  useEffect(() => {
    if (!barcode) return;
    const controller = new AbortController();
    setProduct('loading');
    lookupProduct(barcode, controller.signal)
      .then((r) => setProduct(r.kind === 'found' ? r.product : null))
      .catch(() => !controller.signal.aborted && setProduct(null));
    return () => controller.abort();
  }, [barcode]);

  const loaded = product && product !== 'loading' ? product : undefined;
  // Editing or logging again doesn't wait for the product: until it loads, offer the saved amount's unit.
  const baseUnits: PortionUnit[] = t?.kind === 'product' ? (loaded ? portionUnits(loaded) : source ? ['serving'] : portionUnits(undefined)) : t?.kind === 'meal' ? ['serving'] : portionUnits(undefined);
  const units: PortionUnit[] = portion && !baseUnits.includes(portion.unit) ? [...baseUnits, portion.unit] : baseUnits;
  const estGrams = Number(params.estGrams);

  // Start from the saved log (editing / log again), the meal, the typed name, or the photo estimate.
  useEffect(() => {
    if (initialised || !t) return;
    if (t.kind === 'product' && product === 'loading' && !source) return;
    if (existing) {
      setWhen(new Date(existing.eatenAt));
      setNote(existing.note ?? '');
      setEstimated(!!existing.estimated);
    }
    if (source?.portion) setPortion(source.portion);
    if (t.kind === 'custom') setCustomName(t.name);
    if (t.kind === 'meal') setItems(t.items);
    if (!source && Number.isFinite(estGrams) && estGrams > 0 && units.includes('g')) {
      setPortion({ amount: Math.round(estGrams), unit: 'g' });
      setEstimated(true);
    }
    setInitialised(true);
  }, [initialised, t, product, existing, source, estGrams, units]);

  // Back to the Food Tracking tab, where the new or changed log shows, with a confirmation.
  const done = (saved?: string) => {
    router.dismissAll();
    router.navigate((saved ? { pathname: '/habits', params: { saved } } : '/habits') as Href);
  };
  const now = new Date();
  const shift = (minutes: number) => setWhen((w) => clampToNow(new Date(w.getTime() + minutes * 60_000)));
  const daysAgo = Math.round((startOfDay(now).getTime() - startOfDay(when).getTime()) / 86_400_000);

  // Saves only what's needed (food, amount, time, note) and waits for the server to confirm, at most
  // SAVE_TIMEOUT_MS. Nothing else (images, suggestions, nutrition lookups) runs before it.
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const details = { eatenAt: when, portion, estimated: estimated && !!portion, note };
    try {
      if (existing) await updateLog(existing.id, details, t?.kind === 'meal' ? items : undefined);
      else if (t) {
        const id = (newId.current ??= newLogId());
        if (t.kind === 'product' && loaded) await addLog(loaded, details, id);
        else if (t.kind === 'product' && again) await addLogLike(again, details, id);
        else if (t.kind === 'custom') await addCustomLog(customName, details, id);
        else if (t.kind === 'meal') await addMealLog({ name: t.name, items }, details, id);
        else throw new Error('Nothing to save.');
        // Copying the photo is local and quick; a failure never undoes the saved log.
        if (pickedPhoto && keep) await keepPhoto(id, pickedPhoto).catch(() => undefined);
      }
      done(existing ? 'Changes saved' : `Saved: ${savedName}`);
    } catch (e) {
      setError(saveErrorText(e, !!existing));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert('Delete this log?', 'It’s removed from your history and taste profile, with its photo if you kept one. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            if (existing) await deleteLog(existing.id);
            done('Log deleted');
          } catch (e) {
            setError(`Couldn’t delete: ${reasonText(e)} The entry is unchanged; try again later.`);
          }
        },
      },
    ]);

  if (log.status === 'signed_out') {
    return (
      <AuthLayout colors={colors} title="Log food" subtitle="Food logs are saved to your account, so sign in first. Logging is optional.">
        <View style={authStyles.actions}>
          <ActionButton label="Sign in" variant="primary" onPress={() => router.replace('/account/sign-in')} colors={colors} />
        </View>
      </AuthLayout>
    );
  }

  const waiting = target === 'waiting' || (t?.kind === 'product' && product === 'loading' && !source) || (!!t && !initialised);
  const missing = !waiting && (!t || (t.kind === 'product' && product === null && !source));
  const savedName = (t?.kind === 'custom' ? customName.trim() : t?.kind === 'meal' ? t.name : (source?.name ?? (loaded ? cleanText(loaded.product_name) ?? cleanText(loaded.product_name_en) : undefined))) || 'food';
  // Logging again before the product data arrives: the avoid-list check isn't done yet (or couldn't be).
  const avoidUnchecked = t?.kind === 'product' && !loaded && hasAvoidList(diet) ? (product === 'loading' ? 'checking' : 'failed') : null;
  const flags = loaded && hasAvoidList(diet) ? dietFlags(loaded, diet).filter((f) => f.level !== 'ok') : [];
  const keptUri = existing ? keptPhotoUri(existing.id) : undefined;
  const photoUri = keptUri ?? pickedPhoto;
  const title = existing ? 'Edit log' : t?.kind === 'meal' ? 'Log a meal' : t?.kind === 'custom' ? 'Add your own entry' : 'Log food';
  const canSave = existing ? true : t?.kind === 'product' ? !!loaded || !!again : t?.kind === 'custom' ? customName.trim().length > 0 : t?.kind === 'meal' ? items.length > 0 : false;

  return (
    <AuthLayout colors={colors} title={title}>
      {waiting ? (
        <LoadingState label={params.id ? 'Loading your log…' : 'Loading this food…'} colors={colors} />
      ) : missing ? (
        <Notice kind="error" title={params.id ? 'Log not found' : 'Food not found'} colors={colors}>
          {params.id || params.again
            ? 'It may have been deleted on another device.'
            : params.meal
              ? 'This meal has no ingredients, or it was deleted.'
              : 'Open Food Facts doesn’t have this product, or it couldn’t be reached. Go back and try another result, or add your own entry.'}
        </Notice>
      ) : (
        <>
          {t?.kind === 'product' && (
            <ProductIdentity product={loaded} existingName={existing?.name} barcode={t.barcode} imageUrl={existing?.imageUrl} kindSaved={existing?.foodKind} isNew={!existing} colors={colors} />
          )}
          {t?.kind === 'custom' && (
            <View style={styles.block}>
              <Text style={[Type.subheading, { color: colors.text }]}>Food name</Text>
              <TextInput
                value={customName}
                onChangeText={setCustomName}
                editable={!existing}
                placeholder="e.g. Grandma’s lentil soup"
                placeholderTextColor={colors.textSecondary}
                maxLength={200}
                accessibilityLabel="Food name"
                style={[styles.input, styles.single, { color: colors.text, backgroundColor: colors.card, borderColor: colors.cardBorder }]}
              />
              <Text style={[Type.small, { color: colors.textSecondary }]}>
                Your own entry: saved with its name and amount only. Macroyum doesn’t add nutrition facts or a score for it.
              </Text>
            </View>
          )}
          {t?.kind === 'meal' && (
            <View style={styles.block}>
              <Text style={[Type.heading, { color: colors.text }]}>{t.name}</Text>
              <Text style={[Type.small, { color: colors.textSecondary }]}>
                Home-cooked meal · {items.length} {items.length === 1 ? 'ingredient' : 'ingredients'}. Change amounts if they were different this time.
              </Text>
              {items.map((item, i) => (
                <View key={`${item.barcode}-${item.name}-${i}`} style={[styles.item, { borderColor: colors.cardBorder }]}>
                  <Text style={[Type.subheading, { color: colors.text }]} numberOfLines={2}>
                    {item.name}
                    {!item.barcode ? <Text style={[Type.small, { color: colors.textSecondary }]}>  · your entry</Text> : null}
                  </Text>
                  <PortionPicker
                    value={item.portion}
                    units={item.portion ? [item.portion.unit] : ['serving', 'g', 'ml']}
                    onChange={(p) => setItems((all) => all.map((x, n) => (n === i ? { ...x, portion: p } : x)))}
                    compact
                    colors={colors}
                  />
                </View>
              ))}
            </View>
          )}

          {flags.length > 0 && (
            <Notice kind={flags.some((f) => f.level === 'conflict') ? 'error' : 'info'} title="About your allergies and foods to avoid" colors={colors}>
              {`${flags.map((f) => f.text).join('\n')}\nLogging a food doesn’t mean it’s safe for you. Ingredients can change, so always check the package label.`}
            </Notice>
          )}

          {avoidUnchecked === 'checking' && (
            <Text style={[Type.small, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">Checking this food against your avoid list…</Text>
          )}
          {avoidUnchecked === 'failed' && (
            <Notice kind="info" title="Not checked against your avoid list" colors={colors}>
              The product details couldn’t be loaded just now, so Macroyum couldn’t check it for allergies or foods to avoid. That doesn’t mean it’s safe — check the package label.
            </Notice>
          )}

          {t && t.kind !== 'product' && hasAvoidList(diet) && (
            <Notice kind="info" title="Not checked against your avoid list" colors={colors}>
              {t.kind === 'meal'
                ? 'Macroyum can’t check a whole meal or ingredients you named yourself for allergies or foods to avoid. Check each ingredient’s label.'
                : 'Your own entries have no ingredient data, so Macroyum can’t check them for allergies or foods to avoid. That doesn’t mean they’re safe.'}
            </Notice>
          )}

          {photoUri && (
            <View style={styles.photoRow}>
              <Image source={{ uri: photoUri }} style={styles.photo} contentFit="cover" accessibilityLabel="Your food photo" />
              {!existing ? (
                <View style={styles.flex}>
                  <View style={styles.switchRow}>
                    <Text style={[Type.body, styles.flex, { color: colors.text }]}>Keep this photo with the log</Text>
                    <Switch value={keep} onValueChange={setKeep} accessibilityLabel="Keep this photo with the log" />
                  </View>
                  <Text style={[Type.small, { color: colors.textSecondary }]}>
                    {keep ? 'Saved on this phone only, never uploaded.' : 'The photo is deleted once you leave Log food.'}
                  </Text>
                </View>
              ) : (
                <Text style={[Type.small, styles.flex, { color: colors.textSecondary }]}>Kept on this phone only. Deleting the log deletes it too.</Text>
              )}
            </View>
          )}

          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
            {t?.kind === 'meal' ? 'How much of the meal? (optional)' : 'How much? (optional)'}
          </Text>
          {estimated && portion && (
            <Notice kind="info" title="Estimated from your photo" colors={colors}>
              Photo estimates are often off. Check the amount and change it if needed before saving.
            </Notice>
          )}
          <PortionPicker
            value={portion}
            units={units}
            onChange={(p) => {
              setPortion(p);
              setEstimated(false);
            }}
            colors={colors}
          />
          <AmountHint target={t} product={loaded} portion={portion} estGrams={!source && !units.includes('g') && estGrams > 0 ? estGrams : undefined} colors={colors} />

          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>When did you eat it?</Text>
          <View style={styles.chips}>
            <TasteChip label="Today" selected={daysAgo === 0} onPress={() => setWhen((w) => onDay(w, 0))} colors={colors} />
            <TasteChip label="Yesterday" selected={daysAgo === 1} onPress={() => setWhen((w) => onDay(w, 1))} colors={colors} />
          </View>
          <View style={styles.stepRow}>
            <Stepper label="− 1 day" onPress={() => shift(-24 * 60)} colors={colors} />
            <Text style={[styles.value, { color: colors.text }]} accessibilityLiveRegion="polite">
              {when.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
            </Text>
            <Stepper label="+ 1 day" onPress={() => shift(24 * 60)} disabled={when.getTime() + 86_400_000 > now.getTime()} colors={colors} />
          </View>
          <View style={styles.stepRow}>
            <Stepper label={`− ${STEP_MINUTES} min`} onPress={() => shift(-STEP_MINUTES)} colors={colors} />
            <Text
              style={[styles.value, { color: colors.text }]}
              accessibilityLiveRegion="polite"
              accessibilityLabel={`Eaten at ${when.toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}`}>
              {when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
            </Text>
            <Stepper label={`+ ${STEP_MINUTES} min`} onPress={() => shift(STEP_MINUTES)} disabled={when.getTime() + STEP_MINUTES * 60_000 > now.getTime()} colors={colors} />
          </View>
          <View style={styles.stepRow}>
            <Stepper label="− 1 hour" onPress={() => shift(-60)} colors={colors} />
            <Stepper label="+ 1 hour" onPress={() => shift(60)} disabled={when.getTime() + 3_600_000 > now.getTime()} colors={colors} />
          </View>

          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Notes (optional)</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="e.g. with lunch, half the bag"
            placeholderTextColor={colors.textSecondary}
            maxLength={MAX_NOTE_LENGTH}
            multiline
            accessibilityLabel="Notes"
            style={[styles.input, { color: colors.text, backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          />

          {error && (
            <Notice kind="error" colors={colors}>
              {error}
            </Notice>
          )}
          <View style={authStyles.actions}>
            <ActionButton
              label={busy ? 'Saving…' : error ? 'Try again' : existing ? 'Save changes' : 'Log it'}
              variant="primary"
              onPress={save}
              loading={busy}
              disabled={!canSave}
              accessibilityHint="Saves this entry to your food diary"
              colors={colors}
            />
          </View>
          {existing && (
            <View style={authStyles.actions}>
              <ActionButton label="Delete log" variant="secondary" onPress={remove} disabled={busy} colors={colors} />
            </View>
          )}
          <Text style={[authStyles.privacy, { color: colors.textSecondary }]}>
            Saved to your account only. Food logs aren’t shared with other users or advertisers. Photos are never uploaded.
          </Text>
        </>
      )}
    </AuthLayout>
  );
}

/** Photo, name, brand, package size and barcode, so the user can check it's the package they have. */
function ProductIdentity({
  product,
  existingName,
  barcode,
  imageUrl,
  kindSaved,
  isNew,
  colors,
}: {
  product: OffProduct | undefined;
  existingName?: string;
  barcode: string;
  imageUrl?: string;
  kindSaved?: string;
  isNew: boolean;
  colors: PaletteColors;
}) {
  const name = existingName ?? (product ? cleanText(product.product_name) ?? cleanText(product.product_name_en) : undefined);
  const details = [product && cleanText(product.brands), product && cleanText(product.quantity), `Barcode ${barcode}`].filter(Boolean).join(' · ');
  return (
    <View style={styles.food}>
      <ProductImage
        url={imageUrl ?? (product ? productPhotoUrl(product, 'small') : undefined)}
        kind={kindSaved ? parseFoodKind(kindSaved) : product ? foodKind(product) : 'food'}
        lookup={product ? imageLookupFor(product) : savedImageLookup(barcode, name)}
        name={name}
        size="small"
        style={styles.thumb}
        background={colors.chip}
        tint={colors.textSecondary}
      />
      <View style={styles.flex}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={3}>
          {name ?? 'Name not listed'}
        </Text>
        <Text style={[Type.small, { color: colors.textSecondary }]}>{details}</Text>
        {isNew && <Text style={[Type.small, { color: colors.textSecondary }]}>Check this matches your package. If not, go back and pick another.</Text>}
      </View>
    </View>
  );
}

/** What the amount means, and its energy when the product data lists it. Never a guessed value. */
function AmountHint({ target, product, portion, estGrams, colors }: { target: Target | null; product?: OffProduct; portion?: Portion; estGrams?: number; colors: PaletteColors }) {
  const lines: string[] = [];
  if (target?.kind === 'product') {
    const serving = cleanText(product?.serving_size);
    lines.push(serving ? `One serving, as listed on the package: ${serving}.` : 'The package doesn’t list a serving size, so “serving” means your usual portion.');
    if (portion) {
      const kcal = energyFor(product, portion);
      lines.push(kcal !== undefined ? `About ${kcal} kcal for ${portionText(portion)}, from Open Food Facts values.` : 'Energy for this amount isn’t listed in the product data.');
    }
  } else if (target?.kind === 'custom') {
    lines.push('No nutrition data is saved for your own entries.');
  } else if (target?.kind === 'meal') {
    lines.push('“Servings” here means portions of this meal as you made it.');
  }
  if (estGrams) lines.push(`Your photo suggested about ${Math.round(estGrams)} g, but this product isn’t measured in grams, so it wasn’t filled in.`);
  return <Text style={[Type.small, { color: colors.textSecondary }]}>{lines.join(' ')}</Text>;
}

/** Why the save didn't finish. The entry stays on screen either way. */
function saveErrorText(e: unknown, editing: boolean): string {
  const kept = editing ? '' : ' It’s kept on this phone and shows as “Not saved” in your diary.';
  return `Not saved: ${reasonText(e)}${kept} Tap Try again — it can’t be added twice.`;
}

/** The cause found when Firebase didn't confirm a write. */
function reasonText(e: unknown): string {
  switch (e instanceof SaveError ? e.reason : 'other') {
    case 'not_set_up':
      return 'Firebase answered that Cloud Firestore isn’t set up for this app’s project. The app owner needs to create the Firestore database in the Firebase console and publish firestore.rules.';
    case 'rules':
      return 'Firebase refused it under the database’s security rules. The app owner may need to publish the latest firestore.rules.';
    case 'offline':
      return 'no connection to Firebase.';
    case 'unconfirmed':
      return 'Firebase didn’t confirm it in time.';
    default:
      return 'Firebase reported an error.';
  }
}

function Stepper({ label, onPress, disabled, colors }: { label: string; onPress: () => void; disabled?: boolean; colors: PaletteColors }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label.replace('−', 'minus').replace('+', 'plus')}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.stepper,
        { backgroundColor: colors.card, borderColor: colors.cardBorder },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.8 },
      ]}>
      <Text style={[styles.stepperText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

function roundDown(d: Date) {
  const r = new Date(d);
  r.setMinutes(Math.floor(r.getMinutes() / STEP_MINUTES) * STEP_MINUTES, 0, 0);
  return r;
}

function clampToNow(d: Date) {
  return d.getTime() > Date.now() ? roundDown(new Date()) : d;
}

function onDay(time: Date, daysAgo: number) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return clampToNow(d);
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  block: { gap: Spacing.two },
  food: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  thumb: { width: 64, height: 64, borderRadius: 14 },
  name: { fontSize: 18, fontWeight: '600' },
  heading: { fontSize: 18, fontWeight: '600', marginTop: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  item: { gap: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  value: { fontSize: 22, fontWeight: '600', minWidth: 130, textAlign: 'center' },
  stepper: { minHeight: 44, minWidth: 44, paddingHorizontal: Spacing.three, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepperText: { fontSize: 15, fontWeight: '600' },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  photo: { width: 72, height: 72, borderRadius: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: { minHeight: 80, borderRadius: 14, borderWidth: 1.5, padding: Spacing.three, fontSize: 16, textAlignVertical: 'top' },
  single: { minHeight: 48 },
});
