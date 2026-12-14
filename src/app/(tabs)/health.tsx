import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { formatNumber } from '@/components/nutrition-facts';
import { TasteChip } from '@/components/taste-chip';
import { Card, EmptyState, LoadingState, SectionHeading, PressableScale } from '@/components/ui';
import { Type, usePalette, type PaletteColors } from '@/constants/macroyum-palette';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { typicalValuesFor } from '@/lib/alternatives';
import { setAgeGroup, useAppPrefs } from '@/lib/app-prefs';
import { useFoodLog, type FoodLog } from '@/lib/food-log';
import { getMacroyumScore } from '@/lib/macroyum-score';
import {
  comparable,
  dayKey,
  nutritionSnapshot,
  parseDayKey,
  periodOf,
  shiftPeriod,
  summarizePeriod,
  type Assessment,
  type NutrientSummary,
  type NutritionSnapshot,
  type Period,
  type PeriodKind,
  type PeriodSummary,
  varietyOf,
} from '@/lib/nutrition-summary';
import { lookupProducts } from '@/lib/open-food-facts';
import { isLiquid } from '@/lib/portions';
import { CollapsingScreen } from '@/components/collapsing-header';
import { Bars, Meter, Ring, Trend, useCountUp } from '@/components/charts';
import { barsSummary, entriesOverPeriod, scoreOverPeriod, scoreSummary, type ScorePoint } from '@/lib/chart-math';

const KINDS: { kind: PeriodKind; label: string; noun: string }[] = [
  { kind: 'day', label: 'Day', noun: 'day' },
  { kind: 'week', label: 'Week', noun: 'week' },
  { kind: 'month', label: 'Month', noun: 'month' },
  { kind: 'year', label: 'Year', noun: 'year' },
];
const NOUN: Record<PeriodKind, string> = { day: 'day', week: 'week', month: 'month', year: 'year' };
/** Older logs (saved before nutrition was kept with each log) get current database values, at most this many products per view. */
const MAX_LOOKUPS = 100;

/**
 * Daily Health: nutrition summaries of the user's own logged foods for a day, week (Mon–Sun), month or year,
 * in the phone's time zone. General information only — never a diagnosis or a judgement of the person.
 */
export default function HealthScreen() {
  const router = useRouter();
  const colors = usePalette();
  const log = useFoodLog();
  const prefs = useAppPrefs();
  const ageGroup = prefs.prefs.ageGroup;
  const params = useLocalSearchParams<{ period?: string; start?: string }>();

  const [period, setPeriod] = useState<Period>(() => periodOf('week', new Date()));
  // Opened from a summary notification: show that period.
  useEffect(() => {
    const kind = KINDS.find((k) => k.kind === params.period)?.kind;
    const start = parseDayKey(params.start);
    if (kind && start) setPeriod(periodOf(kind, start));
  }, [params.period, params.start]);

  const now = new Date();
  const isCurrent = period.start <= now && now < period.end;
  const canGoForward = shiftPeriod(period, 1).start <= now;
  const previous = shiftPeriod(period, -1);
  const ready = log.status === 'ready' ? log : null;

  // Product data for older logs without saved nutrition (fetched once, cached for the session).
  const [fetched, setFetched] = useState<Map<string, NutritionSnapshot>>(new Map());
  const [fetchState, setFetchState] = useState<'idle' | 'loading' | 'error'>('idle');
  const needed = useMemo(() => {
    if (!ready) return [];
    const codes = ready.logs
      .filter((l) => l.source === 'product' && l.portion && !l.nutrition && inRange(l, previous.start, period.end))
      .map((l) => l.barcode);
    return [...new Set(codes)].filter((c) => !fetched.has(c)).slice(0, MAX_LOOKUPS);
  }, [ready, previous.start, period.end, fetched]);
  const neededKey = needed.join(',');
  useEffect(() => {
    if (!needed.length) return;
    const controller = new AbortController();
    setFetchState('loading');
    (async () => {
      const found = new Map<string, NutritionSnapshot>();
      for (let i = 0; i < needed.length; i += 50) {
        const products = await lookupProducts(needed.slice(i, i + 50), controller.signal);
        for (const [code, p] of products) {
          const liquid = isLiquid(p);
          found.set(code, nutritionSnapshot(p, liquid === undefined ? undefined : liquid ? 'ml' : 'g', getMacroyumScore(p, typicalValuesFor(code))));
        }
      }
      if (controller.signal.aborted) return;
      // Products that couldn't be found stay unknown; mark them so they aren't asked for again.
      setFetched((prev) => {
        const next = new Map(prev);
        for (const c of needed) next.set(c, found.get(c) ?? { per100: {}, perServing: {} });
        return next;
      });
      setFetchState('idle');
    })().catch(() => !controller.signal.aborted && setFetchState('error'));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [neededKey]);

  const snapshotOf = (l: FoodLog) => l.nutrition ?? fetched.get(l.barcode);
  const summary = ready ? summarizePeriod(ready.logs, snapshotOf, period, ageGroup, now) : null;
  const prevSummary = ready ? summarizePeriod(ready.logs, snapshotOf, previous, ageGroup, now) : null;
  const showComparison = summary && prevSummary && comparable(summary, prevSummary);
  // One summary per day (or month) for the score line: only redone when the logs, data or period change.
  const trend = useMemo(
    () => (ready && period.kind !== 'day' ? scoreOverPeriod(period, now, (p) => summarizePeriod(ready.logs, snapshotOf, p, ageGroup, now).score?.value) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, fetched, period, ageGroup, now.toDateString()]
  );
  const usingCurrentValues = ready ? ready.logs.filter((l) => !l.nutrition && l.source === 'product' && l.portion && fetched.has(l.barcode) && inRange(l, period.start, period.end)).length : 0;

  const setKind = (kind: PeriodKind) => setPeriod(periodOf(kind, isCurrent ? now : period.start));

  return (
    <CollapsingScreen
      title="Daily Health"
      subtitle="General information about the foods you logged. Not medical advice, and not a measure of your health."
      colors={colors}
      contentStyle={styles.content}>

        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Summary period">
          {KINDS.map((k) => (
            <TasteChip key={k.kind} label={k.label} selected={period.kind === k.kind} onPress={() => setKind(k.kind)} colors={colors} />
          ))}
        </View>

        <View style={styles.navRow}>
          <NavButton icon="back" label={`Previous ${NOUN[period.kind]}`} onPress={() => setPeriod(previous)} colors={colors} />
          <View style={styles.navCenter} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${periodTitle(period)}. ${datesIncluded(period, isCurrent)}`}>
            <Text style={[Type.subheading, styles.center, { color: colors.text }]}>{periodTitle(period)}</Text>
            <Text style={[Type.small, styles.center, { color: colors.textSecondary }]}>{datesIncluded(period, isCurrent)}</Text>
          </View>
          <NavButton icon="forward" label={`Next ${NOUN[period.kind]}`} onPress={() => setPeriod(shiftPeriod(period, 1))} disabled={!canGoForward} colors={colors} />
        </View>

        {log.status === 'signed_out' && (
          <EmptyState icon={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }} title="Sign in to see summaries" body="Summaries are made from the foods you log, which are saved to your account." colors={colors}>
            <ActionButton label="Sign in" variant="primary" onPress={() => router.push('/account/sign-in')} colors={colors} />
          </EmptyState>
        )}
        {log.status === 'loading' && <LoadingState label="Loading your food diary…" colors={colors} />}
        {log.status === 'error' && (
          <EmptyState icon={{ ios: 'wifi.exclamationmark', android: 'wifi_off', web: 'wifi_off' }} tone="error" title="Couldn’t load your food diary" body="Check your connection and try again." colors={colors} />
        )}

        {summary && prevSummary && (
          <>
            <ScoreHero summary={summary} colors={colors} />
            {period.kind !== 'day' && summary.entries > 0 && ready && (
              <>
                <TrendCard points={trend} byMonth={period.kind === 'year'} colors={colors} />
                <ActivityCard logs={ready.logs} period={period} now={now} colors={colors} />
              </>
            )}
            {summary.entries > 0 && ready && <VarietyCard logs={ready.logs} period={period} colors={colors} />}
            <AgeCard ageGroup={ageGroup} colors={colors} />
            <CoverageCard summary={summary} isCurrent={isCurrent} usingCurrentValues={usingCurrentValues} fetchState={fetchState} colors={colors} />

            {summary.entries === 0 ? (
              <EmptyState
                icon={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }}
                title={`Nothing logged this ${NOUN[period.kind]}`}
                body="Summaries use only the foods you log. Log a food to see a summary here, or go to an earlier period."
                colors={colors}>
                <ActionButton label="Log food" variant="primary" onPress={() => router.push('/search?mode=log' as Href)} colors={colors} />
              </EmptyState>
            ) : (
              <>
                <ScoreDetails summary={summary} previous={showComparison ? prevSummary : undefined} colors={colors} />
                <NutrientSections summary={summary} previous={showComparison ? prevSummary : undefined} colors={colors} />
              </>
            )}
            <SafetyCard colors={colors} />
          </>
        )}
    </CollapsingScreen>
  );
}

function inRange(l: FoodLog, start: Date, end: Date) {
  const t = new Date(l.eatenAt);
  return t >= start && t < end;
}

function periodTitle(p: Period): string {
  const s = p.start;
  if (p.kind === 'day') return s.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  if (p.kind === 'week') return `Week of ${s.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  if (p.kind === 'month') return s.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return String(s.getFullYear());
}

function datesIncluded(p: Period, isCurrent: boolean): string {
  const last = new Date(p.end.getFullYear(), p.end.getMonth(), p.end.getDate() - 1);
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const range = p.kind === 'day' ? fmt(p.start) : `${fmt(p.start)} – ${fmt(last)}`;
  return isCurrent ? `${range} · in progress` : range;
}

function NavButton({ icon, label, onPress, disabled, colors }: { icon: 'back' | 'forward'; label: string; onPress: () => void; disabled?: boolean; colors: PaletteColors }) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.navButton, { backgroundColor: colors.card, borderColor: colors.cardBorder }, disabled && { opacity: 0.35 }]}>
      <SymbolView
        name={icon === 'back' ? { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' } : { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        size={18}
        tintColor={colors.text}
      />
    </PressableScale>
  );
}

/** Age group decides whether adult references are compared. Optional, kept on this phone only. */
function AgeCard({ ageGroup, colors }: { ageGroup: 'adult' | 'under19' | undefined; colors: PaletteColors }) {
  const [editing, setEditing] = useState(false);
  if (ageGroup && !editing) {
    return (
      <View style={styles.inlineRow}>
        <Text style={[Type.small, styles.flex, { color: colors.textSecondary }]}>
          {ageGroup === 'adult'
            ? 'Compared with general references for adults 19 and older.'
            : 'Under 19: nutrient needs change with age, so Macroyum shows amounts without comparing them with adult references.'}
        </Text>
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel="Change age group" hitSlop={8} style={styles.linkTap}>
          <Text style={[Type.small, styles.link, { color: colors.brandText }]}>Change</Text>
        </Pressable>
      </View>
    );
  }
  const choose = (g: 'adult' | 'under19' | undefined) => {
    void setAgeGroup(g);
    setEditing(false);
  };
  return (
    <Card colors={colors}>
      <Text style={[Type.subheading, { color: colors.text }]}>Compare with general references? (optional)</Text>
      <Text style={[Type.small, { color: colors.textSecondary }]}>
        Reference amounts differ by age. Macroyum uses adult references only if you’re 19 or older. Your answer stays on this phone. Without it, amounts are shown without comparisons.
      </Text>
      <View style={styles.chips}>
        <TasteChip label="19 or older" selected={ageGroup === 'adult'} onPress={() => choose('adult')} colors={colors} />
        <TasteChip label="Under 19" selected={ageGroup === 'under19'} onPress={() => choose('under19')} colors={colors} />
        {ageGroup && <TasteChip label="Don’t compare" selected={false} onPress={() => choose(undefined)} colors={colors} />}
      </View>
    </Card>
  );
}

function CoverageCard({ summary, isCurrent, usingCurrentValues, fetchState, colors }: { summary: PeriodSummary; isCurrent: boolean; usingCurrentValues: number; fetchState: string; colors: PaletteColors }) {
  const { days } = summary;
  const lines: string[] = [];
  if (summary.withoutAmount) lines.push(`${summary.withoutAmount} ${plural(summary.withoutAmount, 'entry has', 'entries have')} no amount, so ${summary.withoutAmount === 1 ? 'it isn’t' : 'they aren’t'} counted in nutrients.`);
  if (summary.ownOrMeal) lines.push(`${summary.ownOrMeal} home-cooked ${plural(summary.ownOrMeal, 'meal or own entry', 'meals or own entries')} can’t be counted: there’s no nutrition data for them.`);
  if (summary.noData) lines.push(`${summary.noData} ${plural(summary.noData, 'entry', 'entries')} without product nutrition data.`);
  if (summary.estimatedAmounts) lines.push(`${summary.estimatedAmounts} ${plural(summary.estimatedAmounts, 'amount was', 'amounts were')} estimated from a photo, so ${summary.estimatedAmounts === 1 ? 'it' : 'they'} may be off.`);
  if (usingCurrentValues) lines.push(`${usingCurrentValues} older ${plural(usingCurrentValues, 'entry uses', 'entries use')} today’s Open Food Facts values, as nutrition wasn’t saved with ${usingCurrentValues === 1 ? 'it' : 'them'}.`);
  return (
    <Card colors={colors}>
      <Text style={[Type.subheading, { color: colors.text }]} accessibilityRole="header">
        {`Foods logged on ${days.logged} of ${isCurrent ? `${days.elapsed} days so far` : `${days.total} days`}`}
      </Text>
      <View style={[styles.meter, { backgroundColor: colors.chip }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.meterFill, { backgroundColor: colors.primary, width: `${Math.round((days.logged / Math.max(1, isCurrent ? days.elapsed : days.total)) * 100)}%` }]} />
      </View>
      <Text style={[Type.small, { color: colors.textSecondary }]}>
        {`${summary.entries} ${plural(summary.entries, 'entry', 'entries')}, ${summary.withAmount} counted in nutrient totals. Days without logs aren’t counted as eating nothing — averages use only days with logs.`}
      </Text>
      {lines.map((l) => (
        <Text key={l} style={[Type.small, { color: colors.text }]}>{`• ${l}`}</Text>
      ))}
      {fetchState === 'loading' && <Text style={[Type.small, { color: colors.textSecondary }]}>Loading nutrition data for older entries…</Text>}
      {fetchState === 'error' && <Text style={[Type.small, { color: colors.textSecondary }]}>Couldn’t load nutrition data for some older entries; they’re shown as unknown.</Text>}
    </Card>
  );
}

/** Entries per day (or month, for a year), with the chosen bar's entries listed underneath. */
function ActivityCard({ logs, period, now, colors }: { logs: readonly FoodLog[]; period: Period; now: Date; colors: PaletteColors }) {
  const [selected, setSelected] = useState<string | undefined>();
  const points = useMemo(() => entriesOverPeriod(logs.map((l) => l.eatenAt), period, now), [logs, period, now.toDateString()]);
  const byMonth = period.kind === 'year';
  const picked = points.find((p) => p.key === selected);
  const pickedLogs = picked
    ? logs
        .filter((l) => {
          const t = new Date(l.eatenAt);
          return byMonth ? t.getFullYear() === picked.date.getFullYear() && t.getMonth() === picked.date.getMonth() : dayKey(t) === picked.key;
        })
        .sort((a, b) => a.eatenAt.localeCompare(b.eatenAt))
    : [];
  return (
    <Card colors={colors}>
      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>{byMonth ? 'Entries per month' : 'Entries per day'}</Text>
      <Bars points={points} selected={selected} onSelect={(k) => setSelected((s) => (s === k ? undefined : k))} summary={barsSummary(points, byMonth ? 'month' : 'day')} colors={colors} />
      {picked && (
        <View style={styles.picked} accessibilityLiveRegion="polite">
          <Text style={[Type.small, styles.bold, { color: colors.text }]}>{`${picked.longLabel}: ${picked.value} ${plural(picked.value, 'entry', 'entries')}`}</Text>
          {pickedLogs.slice(0, 8).map((l) => (
            <Text key={l.id} style={[Type.small, { color: colors.textSecondary }]} numberOfLines={1}>
              {`${byMonth ? new Date(l.eatenAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : new Date(l.eatenAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · ${l.name}`}
            </Text>
          ))}
          {pickedLogs.length > 8 && <Text style={[Type.small, { color: colors.textSecondary }]}>{`and ${pickedLogs.length - 8} more`}</Text>}
        </View>
      )}
    </Card>
  );
}

/** How many different foods and food groups were logged. Counts only: no target and no judgement. */
function VarietyCard({ logs, period, colors }: { logs: readonly FoodLog[]; period: Period; colors: PaletteColors }) {
  const v = useMemo(() => varietyOf(logs, period), [logs, period]);
  const groups = v.groups.length;
  const text = `${v.foods} different ${plural(v.foods, 'food', 'foods')}${groups ? ` from ${groups} food ${plural(groups, 'group', 'groups')}` : ''}`;
  return (
    <Card colors={colors}>
      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>Variety</Text>
      <Text
        style={[Type.body, { color: colors.text }]}
        accessibilityLabel={`${text}${groups ? `: ${v.groups.map((g) => g.label).join(', ')}` : ''}.`}>
        {text}
      </Text>
      {groups > 0 && (
        <View style={styles.varietyChips} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {v.groups.map((g) => (
            <View key={g.kind} style={[styles.varietyChip, { backgroundColor: colors.mintSoft }]}>
              <Text style={[Type.small, { color: colors.onMintSoft }]}>{g.label}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={[Type.small, { color: colors.textSecondary }]}>
        Food groups come from each food’s category in its data, so foods without one aren’t counted in a group.
      </Text>
    </Card>
  );
}

const CONFIDENCE_TEXT = {
  high: 'High: most entries had an amount and a score, with few estimates.',
  medium: 'Medium: some entries couldn’t be scored or rest on estimates.',
  low: 'Low: fewer than half the entries could be scored.',
};

/**
 * The period's score as a large ring that sweeps round while the number counts up, then three plain
 * numbers. No score (nothing logged, or nothing scorable) shows an empty ring and no number.
 */
function ScoreHero({ summary, colors }: { summary: PeriodSummary; colors: PaletteColors }) {
  const s = summary.score;
  return (
    <Card colors={colors} style={styles.hero}>
      <Text accessibilityRole="header" style={[Type.subheading, styles.center, { color: colors.text }]}>Nutrition score of your logged foods</Text>
      <Ring
        fraction={s ? s.value / 100 : 0}
        size={200}
        stroke={16}
        color={colors.primary}
        gradient={[colors.ringStart, colors.ringEnd]}
        track={colors.mintSoft}
        duration={900}
        label={s ? `Score ${s.value} out of 100. ${cap(s.confidence)} confidence.` : 'No score yet.'}>
        {s ? (
          <ScoreNumber value={s.value} colors={colors} />
        ) : (
          <Text style={[Type.subheading, styles.center, { color: colors.textSecondary }]}>No score yet</Text>
        )}
      </Ring>
      {s && (
        <View style={[styles.pill, { backgroundColor: colors.mintSoft }]}>
          <Text style={[Type.small, styles.bold, { color: colors.onMintSoft }]}>{`${cap(s.confidence)} confidence`}</Text>
        </View>
      )}
      <View style={styles.stats}>
        <Stat value={String(summary.entries)} label={plural(summary.entries, 'entry', 'entries')} colors={colors} />
        <Stat value={String(summary.days.logged)} label={summary.days.logged === 1 ? 'day logged' : 'days logged'} colors={colors} />
        <Stat value={s ? String(s.scored) : undefined} label="scored" colors={colors} />
      </View>
    </Card>
  );
}

/** One of the three numbers under the ring. A missing value shows a dash, never 0. */
function Stat({ value, label, colors }: { value?: string; label: string; colors: PaletteColors }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value ?? 'Not available'} ${label}`}>
      <Text style={[styles.statValue, { color: colors.text }]}>{value ?? '–'}</Text>
      <Text style={[Type.small, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

/** The score for each day (or month, for a year) as a smooth line; days without a score leave a gap. */
function TrendCard({ points, byMonth, colors }: { points: readonly ScorePoint[]; byMonth: boolean; colors: PaletteColors }) {
  return (
    <Card colors={colors}>
      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>{byMonth ? 'Score by month' : 'Score by day'}</Text>
      <Trend points={points} summary={scoreSummary(points, byMonth ? 'month' : 'day')} colors={colors} />
    </Card>
  );
}

/** How the score is worked out, what it means and doesn't, and the previous period. */
function ScoreDetails({ summary, previous, colors }: { summary: PeriodSummary; previous?: PeriodSummary; colors: PaletteColors }) {
  const s = summary.score;
  return (
    <Card colors={colors}>
      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>About this score</Text>
      {s ? (
        <>
          <Text style={[Type.small, { color: colors.textSecondary }]}>{`From ${s.scored} of ${summary.entries} ${plural(summary.entries, 'entry', 'entries')}`}</Text>
          <Text style={[Type.small, { color: colors.text }]}>
            {`How it’s worked out: the average Macroyum score (0–100, the score on each product page, as it was when you logged the food) of the ${s.scored} ${plural(s.scored, 'entry', 'entries')} that had an amount and a score, out of ${summary.entries}. Each entry counts once, whatever its size. Higher means the foods’ listed nutrients scored better on average.`}
          </Text>
          <Text style={[Type.small, { color: colors.textSecondary }]}>{CONFIDENCE_TEXT[s.confidence]}</Text>
          {previous?.score && (
            <Text style={[Type.small, { color: colors.textSecondary }]}>{`Previous ${NOUN[summary.period.kind]}: ${previous.score.value} (from ${previous.score.scored} ${plural(previous.score.scored, 'entry', 'entries')}).`}</Text>
          )}
          <Text style={[Type.small, { color: colors.textSecondary }]}>
            The score describes foods, not you or your health, and isn’t a goal to chase. It doesn’t mean any food is safe for your allergies.
          </Text>
        </>
      ) : (
        <Text style={[Type.small, { color: colors.textSecondary }]}>
          No score for this period: none of the entries had both an amount and a product score. Own entries and home-cooked meals aren’t scored.
        </Text>
      )}
    </Card>
  );
}

function ScoreNumber({ value, colors }: { value: number; colors: PaletteColors }) {
  const shown = useCountUp(value);
  return (
    <View style={styles.ringCenter}>
      <Text style={[styles.scoreValue, { color: colors.text }]}>{shown}</Text>
      <Text style={[Type.small, { color: colors.textSecondary }]}>/ 100</Text>
    </View>
  );
}

const GROUPS: { key: Assessment; title: string; intro: string }[] = [
  { key: 'nearLimit', title: 'Near or above a recommended limit', intro: 'Your logged foods were near or above these general limits. One period isn’t a diagnosis: what matters depends on the nutrient, its sources, amounts over time and your circumstances.' },
  { key: 'below', title: 'Below a general reference', intro: 'Your logged foods were below these general references. Foods you didn’t log, and nutrients the packages don’t list, aren’t included — so this doesn’t mean you are low in them.' },
  { key: 'met', title: 'Reached the general reference', intro: 'Your logged foods reached these general references, which supports normal body functions.' },
  { key: 'withinLimit', title: 'Under the recommended limit', intro: 'Your logged foods stayed under these general limits.' },
  { key: 'insufficient', title: 'Not enough data to assess', intro: 'Too few entries list these nutrients (or have amounts), so a low total could just be missing data.' },
  { key: 'notCompared', title: 'Amounts in your logged foods', intro: 'Shown without comparisons with adult references.' },
  { key: 'info', title: 'For information', intro: 'Shown without a target.' },
];

function NutrientSections({ summary, previous, colors }: { summary: PeriodSummary; previous?: PeriodSummary; colors: PaletteColors }) {
  return (
    <>
      {GROUPS.map((g) => {
        const items = summary.nutrients.filter((n) => n.assessment === g.key);
        if (items.length === 0) return null;
        return (
          <View key={g.key} style={styles.group}>
            <SectionHeading title={g.title} colors={colors} />
            <Text style={[Type.small, { color: colors.textSecondary }]}>{g.intro}</Text>
            <Card colors={colors}>
              {items.map((n, i) => (
                <NutrientRow key={n.info.key} n={n} prev={previous?.nutrients.find((p) => p.info.key === n.info.key)} kind={summary.period.kind} first={i === 0} colors={colors} />
              ))}
            </Card>
          </View>
        );
      })}
    </>
  );
}

/** Groups where the amount was compared with a reference, so a meter against it is meaningful. */
const COMPARED: Assessment[] = ['met', 'below', 'nearLimit', 'withinLimit'];

function amount(v: number, unit: string) {
  return `${formatNumber(v)} ${unit}`;
}

function NutrientRow({ n, prev, kind, first, colors }: { n: NutrientSummary; prev?: NutrientSummary; kind: PeriodKind; first: boolean; colors: PaletteColors }) {
  const [open, setOpen] = useState(false);
  const { info } = n;
  const partial = n.known < n.entries;
  const value =
    n.known === 0
      ? 'Unknown — not listed for these entries'
      : `${partial ? 'At least ' : ''}${amount(n.perLoggedDay, info.unit)} a day on days with logs${kind === 'day' ? '' : ` · ${partial ? 'at least ' : ''}${amount(n.total, info.unit)} in total`}`;
  const showPrev = prev && prev.known > 0 && prev.known / Math.max(1, prev.entries) >= 0.8;
  return (
    <View style={[styles.nutrient, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.cardBorder }]}>
      <PressableScale
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${info.label}. ${value}.`}
        accessibilityHint="Shows the reference, what it does in the body, and sources"
        style={[styles.nutrientHead]}>
        <View style={styles.flex}>
          <Text style={[Type.body, styles.bold, { color: colors.text }]}>{info.label}</Text>
          <Text style={[Type.small, { color: colors.text }]}>{value}</Text>
          {info.reference !== undefined && n.known > 0 && COMPARED.includes(n.assessment) && (
            <View style={styles.meterRow}>
              <Meter value={n.perLoggedDay} reference={info.reference} colors={colors} />
              <Text style={[Type.small, { color: colors.textSecondary }]}>{`${info.kind === 'limit' ? 'Limit' : 'Reference'} ${amount(info.reference, info.unit)} a day (marker)`}</Text>
            </View>
          )}
          <Text style={[Type.small, { color: colors.textSecondary }]}>
            {`Listed for ${n.known} of ${n.entries} ${plural(n.entries, 'entry', 'entries')}${n.estimated ? ` · ${n.estimated} from photo-estimated amounts` : ''}`}
          </Text>
          {showPrev && <Text style={[Type.small, { color: colors.textSecondary }]}>{`Previous ${NOUN[kind]}: ${amount(prev!.perLoggedDay, info.unit)} a day on days with logs`}</Text>}
        </View>
        <SymbolView name={open ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' } : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={16} tintColor={colors.textSecondary} />
      </PressableScale>
      {open && (
        <View style={styles.details}>
          <Detail label="Reference" text={info.referenceText} colors={colors} />
          <Detail label="Role in the body" text={info.role} colors={colors} />
          {info.tooLittle && <Detail label="If intake stays low over time" text={info.tooLittle} colors={colors} />}
          {info.tooMuch && <Detail label="If intake stays high over time" text={info.tooMuch} colors={colors} />}
          {info.note && <Detail label="Good to know" text={info.note} colors={colors} />}
          <Text style={[Type.small, styles.bold, { color: colors.text }]}>Sources</Text>
          {info.sources.map((s) => (
            <Pressable key={s.url} onPress={() => void WebBrowser.openBrowserAsync(s.url)} accessibilityRole="link" hitSlop={6} style={styles.linkTap}>
              <Text style={[Type.small, styles.link, { color: colors.brandText }]}>{s.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function Detail({ label, text, colors }: { label: string; text: string; colors: PaletteColors }) {
  return (
    <View style={styles.detail}>
      <Text style={[Type.small, styles.bold, { color: colors.text }]}>{label}</Text>
      <Text style={[Type.small, { color: colors.text }]}>{text}</Text>
    </View>
  );
}

function SafetyCard({ colors }: { colors: PaletteColors }) {
  return (
    <View style={[styles.safety, { backgroundColor: colors.chip, borderColor: colors.cardBorder }]}>
      <Text style={[Type.small, styles.bold, { color: colors.text }]}>About these summaries</Text>
      <Text style={[Type.small, { color: colors.text }]}>
        Food logs are often incomplete, and even a complete log can’t diagnose anything about your nutrition or health. Package data can be missing or wrong.
        Symptoms have many possible causes; only a qualified health professional can assess them. If you have questions about what you eat, a doctor or registered dietitian can help.
      </Text>
      <Text style={[Type.small, { color: colors.text }]}>
        Your allergy and avoid-list settings still apply to search and suggestions. Nothing here means a food is safe for your allergies.
      </Text>
    </View>
  );
}

function plural(n: number, one: string, many: string) {
  return n === 1 ? one : many;
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingBottom: BottomTabInset + Spacing.five },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  navCenter: { flex: 1, gap: 2 },
  navButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  ringCenter: { alignItems: 'center' },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1, gap: 2 },
  link: { textDecorationLine: 'underline', fontWeight: '600' },
  linkTap: { minHeight: 44, justifyContent: 'center' },
  bold: { fontWeight: '600' },
  meter: { height: 6, borderRadius: 3, overflow: 'hidden' },
  meterFill: { height: 6, borderRadius: 3 },
  hero: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.four },
  scoreValue: { fontSize: 52, lineHeight: 58, fontWeight: '600', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', alignSelf: 'stretch', marginTop: Spacing.two },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 26, lineHeight: 32, fontWeight: '600', fontVariant: ['tabular-nums'] },
  meterRow: { gap: 6, paddingVertical: 4 },
  picked: { gap: 4, paddingTop: Spacing.one },
  varietyChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  varietyChip: { borderRadius: 14, paddingHorizontal: Spacing.three, paddingVertical: 6 },
  pill: { paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 999 },
  group: { gap: Spacing.two },
  nutrient: { paddingVertical: Spacing.two },
  nutrientHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  details: { gap: Spacing.two, paddingTop: Spacing.two },
  detail: { gap: 2 },
  safety: { borderWidth: 1, borderRadius: 16, padding: Spacing.three, gap: Spacing.two },
});
