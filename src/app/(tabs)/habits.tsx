import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import Animated, { FadeInDown, FadeOut, ReduceMotion, useAnimatedRef } from 'react-native-reanimated';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { ProductImage } from '@/components/product-image';
import { Card, EmptyState, LoadingState, ScoreBadge, SectionHeading, StatusIcon } from '@/components/ui';
import { KIND_LABEL } from '@/components/product-insights';
import { TasteChip } from '@/components/taste-chip';
import { Type, usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAppPrefs } from '@/lib/app-prefs';
import { deleteAllLogs, deleteLog, portionText, retrySave, saveHabits, useFoodLog, type FoodLog } from '@/lib/food-log';
import type { FailReason } from '@/lib/log-outbox';
import { findRecommendations, MIN_FOODS_WITH_FLAVOR_INFO, summarize, type Recommendation } from '@/lib/habits';
import { foodKind, parseFoodKind, productPhotoUrl } from '@/lib/product-photo';
import { syncReminder } from '@/lib/suggestion-reminders';
import type { TraitId } from '@/lib/taste-match';
import { imageLookupFor, savedImageLookup } from '@/lib/food-image-store';
import { CollapsingScreen } from '@/components/collapsing-header';
import { WeekStrip } from '@/components/charts';
import { rowA11yActions, showRowMenu, SwipeRow, type RowAction } from '@/components/swipe-row';
import { PressableScale } from '@/components/ui';
import { haptic } from '@/lib/motion';

const DAYS_SHOWN_STEP = 7;

type RecState = { status: 'idle' | 'loading' | 'error' } | { status: 'ready'; items: Recommendation[] };

export default function HabitsScreen() {
  const router = useRouter();
  const colors = usePalette();
  const log = useFoodLog();
  const diet = useAppPrefs().prefs.diet;
  const [daysShown, setDaysShown] = useState(DAYS_SHOWN_STEP);
  const [recs, setRecs] = useState<RecState>({ status: 'idle' });
  const [reminder, setReminder] = useState<string | null>(null);
  // Set by Log food only after the server confirmed the save.
  const { saved } = useLocalSearchParams<{ saved?: string }>();
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => router.setParams({ saved: undefined }), 5000);
    return () => clearTimeout(timer);
  }, [saved, router]);

  const ready = log.status === 'ready' ? log : null;

  // Week strip → diary: remember where each day sits so a tap can scroll to it.
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const diaryY = useRef(0);
  const dayY = useRef(new Map<string, number>());
  const pendingDay = useRef<string | null>(null);
  const scrollToDay = (key: string) => {
    const y = dayY.current.get(key);
    if (y === undefined) return false;
    scrollRef.current?.scrollTo({ y: Math.max(0, diaryY.current + y - 96), animated: true });
    return true;
  };
  const summary = useMemo(() => (ready ? summarize(ready.logs, ready.habits.hiddenTraits) : null), [ready]);
  const likedKey = summary?.liked.map((t) => t.id).join(',') ?? '';
  const logsKey = ready?.logs.map((l) => l.barcode).join(',') ?? '';

  // Suggestions: only when there's a taste profile; category searches are cached for 10 minutes.
  useEffect(() => {
    if (!ready || !summary || summary.liked.length === 0) {
      setRecs({ status: 'idle' });
      return;
    }
    const controller = new AbortController();
    setRecs({ status: 'loading' });
    findRecommendations(ready.logs, summary, diet, controller.signal)
      .then((items) => !controller.signal.aborted && setRecs({ status: 'ready', items }))
      .catch(() => !controller.signal.aborted && setRecs({ status: 'error' }));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run when the profile, logged foods or avoid list change
  }, [likedKey, logsKey, diet]);

  // Keep the scheduled reminder in step with settings and the latest suggestions.
  const notify = ready?.habits.notify;
  useEffect(() => {
    if (!notify) return;
    const candidates =
      recs.status === 'ready'
        ? recs.items.map((r) => ({ code: r.product.code ?? '', name: displayName(r.product), tasteFit: r.tasteFit, checkIngredients: r.checkIngredients }))
        : recs.status === 'idle' && summary?.liked.length === 0
          ? []
          : undefined;
    syncReminder(notify, candidates)
      .then((r) => setReminder(reminderText(r.status, r.at)))
      .catch(() => setReminder('Reminders couldn’t be scheduled on this phone.'));
  }, [notify, recs, summary]);

  const toggleTrait = (id: TraitId) => {
    if (!ready) return;
    const hidden = ready.habits.hiddenTraits;
    const next = { ...ready.habits, hiddenTraits: hidden.includes(id) ? hidden.filter((t) => t !== id) : [...hidden, id] };
    saveHabits(next).catch(() => Alert.alert('Couldn’t save', 'Check your connection and try again.'));
  };

  const deleteEverything = () =>
    Alert.alert('Delete all food logs?', 'Your whole eating history and the taste profile built from it are deleted from your account. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete all',
        style: 'destructive',
        onPress: () => void deleteAllLogs().catch(() => Alert.alert('Couldn’t delete', 'Check your connection and try again.')),
      },
    ]);

  // The saved banner arrives with a success tap.
  useEffect(() => {
    if (saved) haptic.success();
  }, [saved]);

  const confirmDelete = (l: FoodLog) => {
    const run = () =>
      void deleteLog(l.id)
        .then(() => haptic.success())
        .catch(() => Alert.alert('Couldn’t delete', 'Check your connection and try again.'));
    const message = `${l.name} is removed from your diary. This can’t be undone.`;
    // Alerts don't show on web; use the browser's confirm there.
    if (Platform.OS === 'web') return globalThis.confirm?.(`Delete this entry? ${message}`) && run();
    Alert.alert('Delete this entry?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: run },
    ]);
  };
  const rowActions = (l: FoodLog): { edit: RowAction; again: RowAction; remove: RowAction } => ({
    edit: { label: 'Edit', icon: { ios: 'pencil', android: 'edit', web: 'edit' }, onPress: () => router.push({ pathname: '/log-food', params: { id: l.id } }) },
    again: { label: 'Log again', icon: { ios: 'arrow.clockwise', android: 'replay', web: 'replay' }, onPress: () => router.push({ pathname: '/log-food', params: { again: l.id } }) },
    remove: { label: 'Delete', icon: { ios: 'trash', android: 'delete', web: 'delete' }, onPress: () => confirmDelete(l), destructive: true },
  });

  const todayCount = summary?.days[0] && dayLabel(summary.days[0].date) === 'Today' ? summary.days[0].logs.length : 0;

  return (
    <CollapsingScreen title="Food Tracking" subtitle="Optional. A simple diary of what you eat — not medical or dietary advice." colors={colors} contentStyle={styles.content} scrollRef={scrollRef}>

        {saved ? (
          <Animated.View
            key={saved}
            entering={FadeInDown.springify().damping(16).reduceMotion(ReduceMotion.System)}
            exiting={FadeOut.reduceMotion(ReduceMotion.System)}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={[styles.savedBanner, { backgroundColor: colors.primary }]}>
            <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} size={18} tintColor={colors.onPrimary} />
            <Text style={[Type.small, styles.savedText, { color: colors.onPrimary }]} numberOfLines={2}>{saved}</Text>
          </Animated.View>
        ) : null}

        {/* Add food: search (with optional photo) or scan */}
        <Card colors={colors}>
          <Text style={[Type.subheading, { color: colors.text }]}>Add something you ate</Text>
          <Text style={[Type.small, { color: colors.textSecondary }]}>Search for it, scan it, log a home-cooked meal, or tap a recent food below. You confirm before anything is saved.</Text>
          <ActionButton
            label="Log food"
            variant="primary"
            accessibilityHint="Opens food search to pick what you ate"
            onPress={() => router.push((log.status === 'signed_out' ? '/account/sign-in' : '/search?mode=log') as Href)}
            colors={colors}
          />
          <ActionButton
            label="Scan a barcode"
            variant="secondary"
            accessibilityHint="Scan a package, then tap Log food on its details"
            onPress={() => router.push('/scan')}
            colors={colors}
          />
          <ActionButton
            label="Home-cooked meal"
            variant="secondary"
            accessibilityHint="Add the ingredients and amounts, then log it or save it for next time"
            onPress={() => router.push((log.status === 'signed_out' ? '/account/sign-in' : '/meal') as Href)}
            colors={colors}
          />
        </Card>

        {log.status === 'signed_out' && (
          <EmptyState
            icon={{ ios: 'person.crop.circle.badge.plus', android: 'person_add', web: 'person_add' }}
            title="Sign in to track food"
            body="Food logs are saved to your account so they’re private to you and follow you to a new phone."
            colors={colors}>
            <ActionButton label="Sign in" variant="primary" onPress={() => router.push('/account/sign-in')} colors={colors} />
          </EmptyState>
        )}
        {log.status === 'loading' && <LoadingState label="Loading your food diary…" colors={colors} />}
        {log.status === 'error' && (
          <EmptyState
            icon={{ ios: 'wifi.exclamationmark', android: 'wifi_off', web: 'wifi_off' }}
            tone="error"
            title="Couldn’t load your food diary"
            body="Check your connection. If this keeps happening, Firestore may not be set up for this app yet."
            colors={colors}
          />
        )}

        {ready && summary && (
          <>
            {summary.total > 0 && (
              <View style={styles.stats} accessible accessibilityLabel={`${todayCount} logged today, ${summary.last7Days} in the last 7 days, ${summary.total} in total`}>
                <Stat value={todayCount} label="Today" colors={colors} />
                <Stat value={summary.last7Days} label="Last 7 days" colors={colors} />
                <Stat value={summary.total} label="All time" colors={colors} />
              </View>
            )}

            {summary.recent.length > 0 && (
              <>
                <SectionHeading title="Log again" colors={colors} />
                <Card colors={colors}>
                  {summary.recent.map((f) => (
                    <Pressable
                      key={f.lastId}
                      onPress={() => router.push({ pathname: '/log-food', params: { again: f.lastId } })}
                      accessibilityRole="button"
                      accessibilityLabel={`Log ${f.name} again`}
                      accessibilityHint="Opens Log food with the same food and amount as last time"
                      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                      <ProductImage url={f.imageUrl} kind={parseFoodKind(f.foodKind)} name={f.name} lookup={f.barcode ? savedImageLookup(f.barcode, f.name, f.brand, f.category) : undefined} size="small" style={styles.thumb} background={colors.chip} tint={colors.textSecondary} />
                      <View style={styles.rowText}>
                        <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>{f.name}</Text>
                        {f.source !== 'product' && <Text style={[Type.small, { color: colors.textSecondary }]}>{sourceLabel(f.source)}</Text>}
                      </View>
                      <SymbolView name={{ ios: 'plus.circle', android: 'add_circle', web: 'add_circle' }} size={22} tintColor={colors.brandText} />
                    </Pressable>
                  ))}
                </Card>
              </>
            )}

            <UnsavedNotice logs={ready.logs} colors={colors} />

            <Card colors={colors}>
              <WeekStrip
                eatenAt={ready.logs.map((l) => l.eatenAt)}
                onSelectDay={(key) => {
                  if (scrollToDay(key)) return;
                  // Older day not rendered yet: show more days, then scroll once it's laid out.
                  const index = summary.days.findIndex((d) => d.key === key);
                  if (index < 0) return;
                  pendingDay.current = key;
                  setDaysShown(Math.ceil((index + 1) / DAYS_SHOWN_STEP) * DAYS_SHOWN_STEP);
                }}
                colors={colors}
              />
            </Card>

            <SectionHeading title="Food diary" colors={colors} />
            {summary.days.length === 0 ? (
              <EmptyState
                icon={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }}
                title="Nothing logged yet"
                body="Tap “Log food” after you eat something. Your entries will appear here by day."
                colors={colors}
              />
            ) : (
              <View onLayout={(e) => (diaryY.current = e.nativeEvent.layout.y)}>
              <Card colors={colors}>
                {summary.days.slice(0, daysShown).map((day, i) => (
                  <View
                    key={day.key}
                    onLayout={(e) => {
                      dayY.current.set(day.key, e.nativeEvent.layout.y);
                      if (pendingDay.current === day.key && scrollToDay(day.key)) pendingDay.current = null;
                    }}
                    style={[styles.day, i > 0 && { borderTopColor: colors.cardBorder, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three }]}>
                    <View style={styles.dayHeader}>
                      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>{dayLabel(day.date)}</Text>
                      <Text style={[Type.small, { color: colors.textSecondary }]}>{day.logs.length} {day.logs.length === 1 ? 'entry' : 'entries'}</Text>
                    </View>
                    {day.logs.map((l) => {
                      const a = rowActions(l);
                      return (
                      <View key={l.id}>
                      <SwipeRow left={a.again} right={a.remove} colors={colors}>
                      <PressableScale
                        onPress={a.edit.onPress}
                        onLongPress={() => showRowMenu(l.name, [a.edit, a.again, a.remove])}
                        scaleTo={0.985}
                        accessibilityRole="button"
                        accessibilityLabel={`${l.name}, ${timeLabel(l.eatenAt)}, ${STATE_LABEL[l.saveState ?? 'saved']}`}
                        accessibilityHint="Opens it to edit. Swipe or long-press for more actions."
                        {...rowA11yActions([a.again, a.remove])}
                        style={[styles.row, { backgroundColor: colors.card }]}>
                        <ProductImage url={l.imageUrl} kind={parseFoodKind(l.foodKind)} name={l.name} lookup={l.barcode ? savedImageLookup(l.barcode, l.name, l.brand, l.category) : undefined} size="small" style={styles.thumb} background={colors.chip} tint={colors.textSecondary} />
                        <View style={styles.rowText}>
                          <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>{l.name}</Text>
                          <Text style={[Type.small, { color: colors.textSecondary }]} numberOfLines={2}>
                            {timeLabel(l.eatenAt)}
                            {diaryDetail(l)}
                            {l.note ? ` · ${l.note}` : ''}
                          </Text>
                          <SaveStatus log={l} colors={colors} />
                        </View>
                        <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={14} tintColor={colors.textSecondary} />
                      </PressableScale>
                      </SwipeRow>
                      {l.saveState === 'failed' && <RetryButton id={l.id} name={l.name} colors={colors} />}
                      </View>
                      );
                    })}
                  </View>
                ))}
                {summary.days.length > daysShown && (
                  <ActionButton label="Show earlier days" variant="secondary" onPress={() => setDaysShown((n) => n + DAYS_SHOWN_STEP)} colors={colors} />
                )}
              </Card>
              </View>
            )}

            {summary.frequent.length > 0 && (
              <>
                <SectionHeading title="Most logged" colors={colors} />
                <Card colors={colors}>
                  {summary.frequent.map((f) => (
                    <View key={f.lastId} style={styles.row}>
                      <ProductImage url={f.imageUrl} kind={parseFoodKind(f.foodKind)} name={f.name} lookup={f.barcode ? savedImageLookup(f.barcode, f.name) : undefined} size="small" style={styles.thumb} background={colors.chip} tint={colors.textSecondary} />
                      <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={2}>{f.name}</Text>
                      <Text style={[Type.small, { color: colors.textSecondary }]}>{f.count} times</Text>
                    </View>
                  ))}
                </Card>
              </>
            )}

            {summary.total > 0 && (
              <>
                <SectionHeading title="Your taste profile" eyebrow="From your logs" colors={colors} />
                <Card colors={colors}>
                  {!summary.enoughData ? (
                    <Text style={[Type.body, { color: colors.text }]}>
                      {`Not enough information yet. Macroyum needs at least ${MIN_FOODS_WITH_FLAVOR_INFO} logged foods whose product data describes their flavor (you have ${summary.withFlavorInfo}). It won’t guess your preferences before then.`}
                    </Text>
                  ) : (
                    <Text style={[Type.body, { color: colors.text }]}>
                      {summary.liked.length > 0
                        ? `You often log foods that are ${summary.liked.map((t) => t.label.toLowerCase()).join(', ')}. Suggestions look for these.`
                        : 'No flavor shows up often enough yet to call it a favorite.'}
                    </Text>
                  )}
                  {summary.traits.length > 0 && (
                    <>
                      <Text style={[Type.small, { color: colors.textSecondary }]}>
                        {`Flavors stated in the product data of your logged foods (${summary.withFlavorInfo} of ${summary.total} had any flavor info). Tap one to stop using it for suggestions.`}
                      </Text>
                      <View style={styles.chips}>
                        {summary.traits.map((t) => (
                          <TasteChip
                            key={t.id}
                            label={`${t.label} · ${t.count}${t.hidden ? ' (not used)' : ''}`}
                            selected={!t.hidden && summary.liked.some((l) => l.id === t.id)}
                            onPress={() => toggleTrait(t.id)}
                            colors={colors}
                          />
                        ))}
                      </View>
                    </>
                  )}
                </Card>

                <SectionHeading title="Suggestions for your taste" colors={colors} />
                <Card colors={colors}>
                  {recs.status === 'idle' && (
                    <Text style={[Type.body, { color: colors.textSecondary }]}>Suggestions appear once your taste profile has a likely favorite flavor.</Text>
                  )}
                  {recs.status === 'loading' && <LoadingState label="Finding foods with similar flavors…" colors={colors} />}
                  {recs.status === 'error' && (
                    <Text style={[Type.body, { color: colors.text }]}>Suggestions couldn’t be loaded right now. Try again later.</Text>
                  )}
                  {recs.status === 'ready' && recs.items.length === 0 && (
                    <Text style={[Type.body, { color: colors.text }]}>
                      No new foods found that share your likely favorite flavors and fit your avoid list. Log a few more foods and check back.
                    </Text>
                  )}
                  {recs.status === 'ready' &&
                    recs.items.map((r) => <SuggestionRow key={r.product.code} rec={r} colors={colors} onPress={() => router.push({ pathname: '/product/[barcode]', params: { barcode: r.product.code! } })} />)}
                  {recs.status === 'ready' && recs.items.length > 0 && (
                    <Text style={[Type.small, { color: colors.textSecondary }]}>
                      Taste fit and nutrition score are separate measures. Foods that contain something on your avoid list are left out;
                      “Check ingredients” means the data is missing or unclear. Ingredients can change, so always check the label.
                    </Text>
                  )}
                </Card>
                {reminder && <Text style={[Type.small, { color: colors.textSecondary }]}>{reminder} Change reminders in My Account.</Text>}

                <ActionButton label="Delete all food logs" variant="secondary" onPress={deleteEverything} colors={colors} />
              </>
            )}
            <Text style={[Type.small, { color: colors.textSecondary }]}>
              Saved only to your account. Food logs aren’t shared with other users or advertisers.
            </Text>
          </>
        )}
    </CollapsingScreen>
  );
}

const STATE_LABEL = { saved: 'Saved', saving: 'Saving…', failed: 'Not saved' } as const;

/** Saved only once Firebase confirmed it; Saving while waiting; Not saved when it couldn't be confirmed. */
function SaveStatus({ log, colors }: { log: FoodLog; colors: PaletteColors }) {
  const state = log.saveState ?? 'saved';
  const icon =
    state === 'saved'
      ? { ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }
      : state === 'saving'
        ? { ios: 'arrow.triangle.2.circlepath', android: 'sync', web: 'sync' }
        : { ios: 'exclamationmark.circle', android: 'error', web: 'error' };
  return (
    <View style={styles.status}>
      <SymbolView name={icon as never} size={13} tintColor={state === 'failed' ? colors.errorText : colors.textSecondary} />
      <Text style={[Type.small, { color: state === 'failed' ? colors.errorText : colors.textSecondary }, state !== 'saved' && styles.statusStrong]}>
        {STATE_LABEL[state]}
        {state === 'failed' ? ` — ${REASON_SHORT[log.saveIssue ?? 'other']}` : ''}
      </Text>
    </View>
  );
}

const REASON_SHORT: Record<FailReason, string> = {
  offline: 'no connection',
  not_set_up: 'Firestore isn’t set up',
  rules: 'refused by database rules',
  unconfirmed: 'Firebase didn’t confirm it',
  other: 'couldn’t be saved',
};

function RetryButton({ id, name, colors }: { id: string; name: string; colors: PaletteColors }) {
  const [busy, setBusy] = useState(false);
  return (
    <Pressable
      onPress={async () => {
        if (busy) return;
        setBusy(true);
        await retrySave(id).catch(() => undefined);
        setBusy(false);
      }}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={`Retry saving ${name}`}
      accessibilityState={{ busy, disabled: busy }}
      style={({ pressed }) => [styles.retry, { borderColor: colors.cardBorder }, pressed && styles.pressed]}>
      <Text style={[Type.small, styles.statusStrong, { color: colors.brandText }]}>{busy ? 'Retrying…' : 'Retry saving'}</Text>
    </Pressable>
  );
}

/** Explains entries that aren't saved to the account yet, with the cause found when saving. */
function UnsavedNotice({ logs, colors }: { logs: FoodLog[]; colors: PaletteColors }) {
  const failed = logs.filter((l) => l.saveState === 'failed');
  if (failed.length === 0) return null;
  const notSetUp = failed.some((l) => l.saveIssue === 'not_set_up');
  const rules = failed.some((l) => l.saveIssue === 'rules');
  return (
    <View accessibilityRole="alert" style={[styles.unsaved, { borderColor: colors.errorText, backgroundColor: colors.card }]}>
      <Text style={[Type.small, styles.statusStrong, { color: colors.text }]}>
        {`${failed.length} ${failed.length === 1 ? 'entry isn’t' : 'entries aren’t'} saved to your account`}
      </Text>
      <Text style={[Type.small, { color: colors.text }]}>
        {notSetUp
          ? 'Firebase answered that Cloud Firestore isn’t set up for this app’s project, so nothing can be saved yet. The app owner needs to create the Firestore database in the Firebase console and publish firestore.rules.'
          : rules
            ? 'Firebase refused the save under its security rules. The app owner may need to publish the latest firestore.rules.'
            : 'Firebase hasn’t confirmed these yet — usually no connection.'}{' '}
        They’re kept on this phone with their details. Tap Retry saving on each, or they’re retried the next time you open the app.
      </Text>
    </View>
  );
}

function sourceLabel(source: FoodLog['source']) {
  return source === 'custom' ? 'Your entry · no nutrition data' : source === 'meal' ? 'Home-cooked meal' : '';
}

/** Amount (marked when estimated from a photo) and what kind of entry it is. */
function diaryDetail(l: FoodLog) {
  const amount = portionText(l.portion);
  return [amount && (l.estimated ? `about ${amount} (photo estimate)` : amount), l.source !== 'product' && sourceLabel(l.source)]
    .filter(Boolean)
    .map((p) => ` · ${p}`)
    .join('');
}

function Stat({ value, label, colors }: { value: number; label: string; colors: PaletteColors }) {
  return (
    <View style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
      <Text style={[Type.heading, { color: colors.brandText }]}>{value}</Text>
      <Text style={[Type.small, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

function SuggestionRow({ rec, colors, onPress }: { rec: Recommendation; colors: PaletteColors; onPress: () => void }) {
  const name = displayName(rec.product);
  const ranged = rec.score.min !== rec.score.max;
  const h = rec.health;
  const healthLine =
    h.kind === 'unknown'
      ? `Can’t say if it’s healthier than ${rec.basedOn.name}: ${h.reason}.`
      : h.kind === 'healthier'
        ? `Healthier than ${rec.basedOn.name} by nutrition score (${h.alt} vs ${h.own}).`
        : h.kind === 'same'
          ? `Same nutrition score as ${rec.basedOn.name}.`
          : `Not healthier than ${rec.basedOn.name} (${h.alt} vs ${h.own}).`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint="Opens the product details"
      style={({ pressed }) => [styles.suggestion, { borderColor: colors.cardBorder }, pressed && styles.pressed]}>
      <View style={styles.row}>
        <ProductImage url={productPhotoUrl(rec.product, 'small')} kind={foodKind(rec.product)} name={name} lookup={imageLookupFor(rec.product)} size="small" style={styles.thumbLarge} background={colors.chip} tint={colors.textSecondary} />
        <View style={styles.rowText}>
          <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={2}>{name}</Text>
          <Text style={[styles.small, { color: colors.text }]}>
            Taste fit {rec.tasteFit}/100 · Nutrition score {ranged ? '≈' : ''}
            {rec.score.score}/100 ({KIND_LABEL[rec.score.kind].toLowerCase()})
          </Text>
          {rec.checkIngredients && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><StatusIcon status="caution" color={colors.errorText} size={13} /><Text style={[styles.small, styles.warn, { color: colors.errorText }]}>Check ingredients</Text></View>}
        </View>
        <ScoreBadge score={rec.score.score} approximate={ranged} calculated={rec.score.kind === 'calculated'} size="sm" colors={colors} />
      </View>
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        {`Why: its product data lists ${rec.sharedTraits.join(' and ').toLowerCase()}, flavors in many foods you log. Found among foods like ${rec.basedOn.name}, which you logged ${rec.basedOn.count} times. ${healthLine}`}
      </Text>
    </Pressable>
  );
}

function displayName(p: Recommendation['product']) {
  return (p.product_name || p.product_name_en || 'Name not listed').trim();
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function dayLabel(d: Date) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const diff = Math.round((start - d.getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

function reminderText(status: string, at?: Date) {
  switch (status) {
    case 'scheduled':
    case 'unchanged':
      return at ? `Next reminder: ${at.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.` : null;
    case 'nothing_new':
      return 'No reminder scheduled: there’s no new suggestion that fits your taste and avoid list.';
    case 'no_permission':
      return 'Notifications are blocked for Macroyum. Allow them in your phone’s Settings to get reminders.';
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statusStrong: { fontWeight: '600' },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three, borderWidth: 1, borderRadius: 12, marginLeft: 56, marginBottom: Spacing.two },
  unsaved: { borderWidth: 1, borderLeftWidth: 4, borderRadius: 14, padding: Spacing.three, gap: Spacing.one },
  savedBanner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: 14 },
  savedText: { flex: 1, fontWeight: '600' },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.three, paddingBottom: BottomTabInset + Spacing.five },
  small: { fontSize: 14, lineHeight: 20 },
  warn: { fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 4 },
  rowText: { flex: 1, gap: 2 },
  rowName: { flex: 1, fontSize: 16, fontWeight: '600' },
  thumb: { width: 40, height: 40, borderRadius: 10 },
  thumbLarge: { width: 56, height: 56, borderRadius: 12 },
  day: { gap: Spacing.one },
  dayHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  stats: { flexDirection: 'row', gap: Spacing.two },
  stat: { flex: 1, borderWidth: 1, borderRadius: 16, paddingVertical: Spacing.three, paddingHorizontal: Spacing.two, alignItems: 'center', gap: 2 },
  suggestion: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two, gap: Spacing.one },
  pressed: { opacity: 0.8 },
});
