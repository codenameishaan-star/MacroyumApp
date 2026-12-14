import { SymbolView } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { ProductImage } from '@/components/product-image';
import { StatusIcon, PressableScale } from '@/components/ui';
import {
  cleanText,
  formatNumber,
  NutriScoreRow,
  NutritionTable,
  officialNutriScore,
  per100Basis,
  readNutrient,
} from '@/components/nutrition-facts';
import type { PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import {
  compareHealth,
  findAlternatives,
  MAX_ALTERNATIVES,
  type AlternativesResult,
  type Candidate,
  type HealthComparison,
  type SearchKind,
  type SearchStep,
  type Suggestion,
} from '@/lib/alternatives';
import {
  describeMissing,
  getMacroyumScore,
  type ValueSource,
  getOfficialNutriScore,
  productTypeLabel,
  SCORE_FORMULA,
  type MacroyumScore,
  type ScoreFactor,
} from '@/lib/macroyum-score';
import { LookupError, productPageUrl, type LookupErrorKind, type OffProduct } from '@/lib/open-food-facts';
import {
  CLOSE_MATCH_MIN_SCORE,
  joinLabels,
  lacksTasteInfo,
  PARTIAL_MATCH_MIN_SCORE,
  tasteMatch,
  tasteTraits,
  type TasteMatch,
} from '@/lib/taste-match';
import { notesFor, useTasteState, type TasteState } from '@/lib/taste-store';
import { useAppPrefs, type Diet } from '@/lib/app-prefs';
import { foodKind, productPhotoUrl } from '@/lib/product-photo';
import { conflictsWithDiet, dietFlags, GOALS, hasDiet, type DietFlag } from '@/lib/diet';
import { imageLookupFor } from '@/lib/food-image-store';
import { hasRules, memberCheck, useHousehold } from '@/lib/household';
import { formatMoney, usePrices, valueOf } from '@/lib/prices';
import { Ring, useCountUp } from '@/components/charts';

const DISCLAIMER =
  'The Macroyum Nutrition Score is a general comparison estimate, not medical advice, and not a judgement on whether a food is healthy for everyone.';

// ---------- Loading alternatives (shared by both sections) ----------

type AltState =
  | { status: 'loading' }
  | { status: 'error'; kind: LookupErrorKind }
  | { status: 'ready'; result: AlternativesResult };

export type RankedAlternative = {
  product: OffProduct;
  score: MacroyumScore;
  foundBy: SearchKind;
  match: TasteMatch;
  health: HealthComparison;
};

export type Alternatives = {
  state: AltState;
  /** Best taste alternatives first (at most 3). */
  ranked: RankedAlternative[];
  /** True when nothing reached a partial match, so only the single nearest product is shown. */
  nearestOnly: boolean;
  /** Products found but hidden because their listed data conflicts with the user's diet or allergies. */
  hiddenByDiet: number;
  diet: Diet;
  ownScore: MacroyumScore;
  retry: () => void;
};

const HEALTH_RANK: Record<HealthComparison['kind'], number> = { healthier: 3, same: 2, unknown: 1, not_healthier: 0 };

function matchFor(product: OffProduct, barcode: string, c: Candidate, tasteState: TasteState): TasteMatch {
  return tasteMatch(product, c.product, {
    scannedNotes: notesFor(tasteState, barcode),
    candidateNotes: notesFor(tasteState, c.product.code),
    sameCategory: c.sameCategory,
  });
}

/**
 * Searches once (re-searching only on "Try again"), then ranks every real
 * product found by taste match — re-ranked when the user's notes change.
 * Health is compared separately and only breaks ties.
 */
export function useAlternatives(product: OffProduct, barcode: string): Alternatives {
  const [state, setState] = useState<AltState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const tasteState = useTasteState();
  const tasteRef = useRef(tasteState);
  tasteRef.current = tasteState;
  const diet = useAppPrefs().prefs.diet;
  const dietRef = useRef(diet);
  dietRef.current = diet;

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    // Stop searching once there are enough close taste matches.
    const enough = (candidates: Candidate[]) =>
      candidates.filter(
        (c) => !conflictsWithDiet(c.product, dietRef.current) && matchFor(product, barcode, c, tasteRef.current).level === 'close'
      ).length >=
      MAX_ALTERNATIVES;
    findAlternatives(product, enough, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setState({ status: 'ready', result });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', kind: error instanceof LookupError ? error.kind : 'server' });
      });
    return () => controller.abort();
  }, [product, barcode, attempt]);

  // Typical values from the same-category search fill gaps in the scanned product (labelled as estimates).
  const generic = state.status === 'ready' ? state.result.generic : undefined;
  const ownScore = useMemo(() => getMacroyumScore(product, generic), [product, generic]);

  const { ranked, nearestOnly, hiddenByDiet } = useMemo(() => {
    if (state.status !== 'ready') return { ranked: [], nearestOnly: false, hiddenByDiet: 0 };
    // Goals only break ties: count goal nutrients where the alternative does better.
    const goalWins = (p: OffProduct) => goalComparisons(product, p, diet).filter((g) => g.better).length;
    // Your taste picks on Home only break ties.
    const liked = (p: OffProduct) =>
      tasteTraits(p).filter((t) => tasteState.preferences.includes(t.label as never)).length;
    const fitting = state.result.candidates.filter((c) => !conflictsWithDiet(c.product, diet));
    const hiddenByDiet = state.result.candidates.length - fitting.length;
    const all: RankedAlternative[] = fitting
      .map((c) => {
        const score = getMacroyumScore(c.product, c.sameCategory ? generic : undefined);
        return {
          product: c.product,
          score,
          foundBy: c.foundBy,
          match: matchFor(product, barcode, c, tasteState),
          health: compareHealth(ownScore, score),
        };
      })
      .sort(
        (a, b) =>
          b.match.score - a.match.score ||
          HEALTH_RANK[b.health.kind] - HEALTH_RANK[a.health.kind] ||
          goalWins(b.product) - goalWins(a.product) ||
          liked(b.product) - liked(a.product)
      );
    const good = all.filter((alt) => alt.match.score >= PARTIAL_MATCH_MIN_SCORE).slice(0, MAX_ALTERNATIVES);
    if (good.length > 0) return { ranked: good, nearestOnly: false, hiddenByDiet };
    // Always offer something when real products were found: the single nearest one, clearly labelled.
    return { ranked: all.slice(0, 1), nearestOnly: all.length > 0, hiddenByDiet };
  }, [state, product, barcode, tasteState, diet, generic, ownScore]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { state, ranked, nearestOnly, hiddenByDiet, diet, ownScore, retry };
}

// ---------- 2. Taste alternatives ----------

export function HealthierMatchesSection({
  product,
  barcode,
  colors,
  alternatives,
  onOpenProduct,
  tasteNotes,
}: {
  product: OffProduct;
  barcode: string;
  colors: PaletteColors;
  alternatives: Alternatives;
  onOpenProduct: (code: string) => void;
  tasteNotes: ReactNode;
}) {
  const { state, ranked, nearestOnly, hiddenByDiet, diet, ownScore, retry } = alternatives;
  const scannedNotes = notesFor(useTasteState(), barcode);
  const basis = per100Basis(product);
  const noTasteInfo = lacksTasteInfo(product, scannedNotes);

  return (
    <Section title="Taste alternatives" colors={colors}>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Ranked by how similar the taste is. Whether each one is healthier is shown separately.
      </Text>

      {state.status === 'loading' && (
        <View style={[styles.card, styles.rowCenter, cardStyle(colors)]}>
          <ActivityIndicator color={colors.primary} accessibilityLabel="Searching for taste alternatives" />
          <Text style={[styles.body, styles.shrink, { color: colors.textSecondary }]}>
            Searching Open Food Facts for foods with a similar taste…
          </Text>
        </View>
      )}

      {state.status === 'error' && (
        <View style={[styles.card, cardStyle(colors)]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Couldn’t load taste alternatives</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{altErrorText(state.kind)}</Text>
          <View style={styles.buttonRow}>
            <ActionButton label="Try again" variant="primary" onPress={retry} colors={colors} />
          </View>
        </View>
      )}

      {state.status === 'ready' && (
        <>
          {noTasteInfo && ranked.length > 0 && (
            <InfoCard colors={colors}>
              Open Food Facts doesn’t describe this product’s flavor (for example salty, sweet or spicy), so these
              are rough estimates. Add your own taste notes below to improve them.
            </InfoCard>
          )}

          {nearestOnly && (
            <InfoCard colors={colors}>
              We couldn’t find a close or partial taste match in the product data. This is the nearest real product
              we found — treat it as a rough suggestion, not a similar-tasting pick.
            </InfoCard>
          )}

          {ranked.map((alt, index) => (
            <AlternativeCard
              key={alt.product.code}
              alt={alt}
              scanned={product}
              index={index}
              nearestOnly={nearestOnly}
              diet={diet}
              basis={basis}
              colors={colors}
              onOpenProduct={onOpenProduct}
            />
          ))}

          {ranked.length === 0 && <SuggestionCard suggestion={state.result.suggestion} product={product} colors={colors} />}

          {hiddenByDiet > 0 && (
            <InfoCard colors={colors}>
              {`${hiddenByDiet} ${hiddenByDiet === 1 ? 'product was' : 'products were'} hidden because ${hiddenByDiet === 1 ? 'its' : 'their'} listed ingredients or allergens show something you avoid. Products with missing information are marked “Check ingredients”, not shown as safe. Ingredients can change, so always check the package label.`}
            </InfoCard>
          )}

          {ranked.length > 0 && ranked.length < MAX_ALTERNATIVES && !nearestOnly && (
            <InfoCard colors={colors}>
              {`Only ${ranked.length} of the ${state.result.candidates.length} products we found had enough taste evidence to show, so we’re showing ${ranked.length === 1 ? 'just that one' : `just ${ranked.length}`} rather than adding weaker guesses.`}
            </InfoCard>
          )}

          <Text style={[styles.small, { color: colors.textSecondary }]}>
            Taste matches are estimates. Product data is often incomplete, so a food can taste different from
            what its listing suggests.
          </Text>
          {ownScore.confidence === 'low' && ranked.length > 0 && (
            <Text style={[styles.small, { color: colors.textSecondary }]}>
              This product’s nutrition data is incomplete, so an alternative is only called healthier when its whole
              score range is above this product’s.
            </Text>
          )}
        </>
      )}

      {tasteNotes}

      {state.status === 'ready' && (
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          {searchSummary(state.result.steps, state.result.checked)} Taste match (estimate) compares taste traits only —
          flavor (like salty or sweet), seasoning (like spicy or garlic), texture (like crunchy), preparation (like
          roasted, canned or frozen) and saltiness/sweetness levels — from descriptive words in product names,
          categories, a few telling ingredients, salt and sugar per 100 g, and your notes. Sharing a food group, an
          ingredient or a nutrition profile doesn’t count. “Close” needs {CLOSE_MATCH_MIN_SCORE}+ with at least two
          shared traits and no clear differences; products from outside this product’s own category are labelled
          “Broader match” and can’t score as close. Health is compared separately (Macroyum Nutrition Score, same
          Nutri-Score rules only; nutrients per {basis}). Your taste picks on Home only break ties.
        </Text>
      )}
    </Section>
  );
}

function searchSummary(steps: SearchStep[], checked: number): string {
  if (steps.length === 0) return 'There wasn’t enough product information to search for alternatives.';
  const kind: Record<SearchKind, string> = {
    category: 'same category',
    text: 'name search',
    broader: 'broader category',
  };
  const parts = steps.map((s) =>
    s.ok ? `${kind[s.kind]} ${s.label} (${s.found} new)` : `${kind[s.kind]} ${s.label} (couldn’t load)`
  );
  return `Source: Open Food Facts — searched ${parts.join(', then ')}; ${checked} products checked.`;
}

/** Shown when no real product could be found: places to look, clearly not products. */
function SuggestionCard({ suggestion, product, colors }: { suggestion: Suggestion; product: OffProduct; colors: PaletteColors }) {
  const name = cleanText(product.product_name) ?? cleanText(product.product_name_en);
  const query = suggestion.searchQuery ?? name;
  return (
    <View style={[styles.card, cardStyle(colors)]}>
      <View style={[styles.tag, { backgroundColor: colors.chip, alignSelf: 'flex-start' }]}>
        <Text style={[styles.tagText, { color: colors.chipText }]}>Suggestion — not a verified product</Text>
      </View>
      <Text style={[styles.cardTitle, { color: colors.text }]}>No alternative products found</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Product data for this kind of food is limited, so we couldn’t find a real product to compare. You can browse
        similar foods yourself:
      </Text>
      {suggestion.categoryUrl && (
        <View style={styles.buttonRow}>
          <ActionButton
            label={`Browse “${suggestion.categoryLabel}”`}
            variant="secondary"
            onPress={() => openUrl(suggestion.categoryUrl!)}
            colors={colors}
            accessibilityHint="Opens this food category on the Open Food Facts website"
          />
        </View>
      )}
      {query && (
        <View style={styles.buttonRow}>
          <ActionButton
            label={`Search online for “${query}”`}
            variant="secondary"
            onPress={() => openUrl(`https://www.google.com/search?q=${encodeURIComponent(query)}`)}
            colors={colors}
            accessibilityHint="Opens a web search. Not a store page."
          />
        </View>
      )}
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        These open the Open Food Facts category page or a web search. They aren’t product recommendations, and
        prices and availability aren’t checked.
      </Text>
    </View>
  );
}

const LEVEL_LABEL: Record<TasteMatch['level'], string> = {
  close: 'Close taste match',
  partial: 'Partial match (estimated)',
  weak: 'Weak match (estimated)',
  uncertain: 'Uncertain (taste data missing)',
};

function AlternativeCard({
  alt,
  scanned,
  index,
  nearestOnly,
  diet,
  basis,
  colors,
  onOpenProduct,
}: {
  alt: RankedAlternative;
  scanned: OffProduct;
  index: number;
  nearestOnly: boolean;
  diet: Diet;
  basis: string;
  colors: PaletteColors;
  onOpenProduct: (code: string) => void;
}) {
  const { product, match, health } = alt;
  const flags = dietFlags(product, diet).filter((f) => f.level !== 'ok');
  const goals = goalComparisons(scanned, product, diet);
  const name = productName(product) ?? '';
  const brand = cleanText(product.brands);
  const tasteReason = buildTasteReason(match);
  const nutritionReason = buildNutritionReason(scanned, product, health, basis);
  const isTop = index === 0;
  const badge = isTop ? (match.level === 'close' ? 'Closest taste match' : 'Nearest available option') : undefined;
  const healthValue = HEALTH_LABEL[health.kind];
  const healthDetail = health.kind === 'unknown' ? `can’t compare` : `score ${health.alt} vs ${health.own}`;
  const priceText = pricedComparison(usePrices().value.prices, product, scanned);

  return (
    <View style={[styles.card, cardStyle(colors), isTop && match.level === 'close' && { borderColor: colors.primary, borderWidth: 2 }]}>
      {badge && (
        <View style={[styles.topBadge, { backgroundColor: match.level === 'close' ? colors.mintSoft : colors.chip }]}>
          <SymbolView
            name={
              match.level === 'close'
                ? { ios: 'star.fill', android: 'star', web: 'star' }
                : { ios: 'scope', android: 'my_location', web: 'my_location' }
            }
            size={13}
            tintColor={match.level === 'close' ? colors.onMintSoft : colors.chipText}
          />
          <Text style={[styles.topBadgeText, { color: match.level === 'close' ? colors.onMintSoft : colors.chipText }]}>{badge}</Text>
        </View>
      )}

      <View
        style={styles.altHeader}
        accessible
        accessibilityLabel={`${badge ? `${badge}. ` : ''}${name}${brand ? `, ${brand}` : ''}. ${LEVEL_LABEL[match.level]}${match.broader ? ', broader match' : ''}, taste estimate ${match.score} out of 100, ${match.confidence} confidence. Health compared with the scanned product: ${healthValue}${health.kind === 'unknown' ? '' : `, nutrition score ${health.alt} versus ${health.own}`}.`}>
        <ProductImage
          url={productPhotoUrl(product, 'small')}
          kind={foodKind(product)}
          lookup={imageLookupFor(product)}
          name={name}
          size="small"
          style={styles.altImage}
          background={colors.chip}
          tint={colors.textSecondary}
        />
        <View style={styles.altTitleBlock}>
          <Text style={[styles.altName, { color: colors.text }]} numberOfLines={2}>
            {name}
          </Text>
          {brand ? (
            <Text style={[styles.small, { color: colors.textSecondary }]} numberOfLines={1}>
              {brand}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.tagRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={[styles.tag, { backgroundColor: match.level === 'close' ? colors.mintSoft : colors.chip }]}>
          <Text style={[styles.tagText, { color: match.level === 'close' ? colors.onMintSoft : colors.chipText }]}>
            {LEVEL_LABEL[match.level]}
          </Text>
        </View>
        {flags.some((f) => f.level === 'caution' || f.level === 'unknown') && (
          <View style={[styles.tag, { backgroundColor: colors.errorBackground }]}>
            <View style={styles.iconRow}>
              <StatusIcon status="caution" color={colors.errorText} size={12} />
              <Text style={[styles.tagText, { color: colors.errorText }]}>Check ingredients</Text>
            </View>
          </View>
        )}
        {match.broader && (
          <View style={[styles.tag, { backgroundColor: colors.chip }]}>
            <Text style={[styles.tagText, { color: colors.chipText }]}>
              {alt.foundBy === 'text' ? 'Broader match · name search' : 'Broader match'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.metricRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Metric
          colors={colors}
          label="Taste match (estimate)"
          value={match.score}
          outOf
          detail={`${match.confidence} confidence`}
          warn={match.level !== 'close'}
        />
        <Metric colors={colors} label="Health vs scanned" value={healthValue} detail={healthDetail} warn={health.kind === 'not_healthier'} />
      </View>

      <Text style={[styles.body, { color: colors.text }]}>
        <Text style={styles.reasonLabel}>Why it was chosen: </Text>
        {tasteReason}
      </Text>
      <Text style={[styles.body, { color: colors.text }]}>
        <Text style={styles.reasonLabel}>Nutrition: </Text>
        {nutritionReason}
      </Text>

      {goals.length > 0 && (
        <Text style={[styles.body, { color: colors.text }]}>
          <Text style={styles.reasonLabel}>Your goals: </Text>
          {goals.map((g) => g.text).join('; ')}.
        </Text>
      )}
      {flags.length > 0 && <DietFlagList flags={flags} colors={colors} />}
      {priceText && (
        <Text style={[styles.body, { color: colors.text }]}>
          <Text style={styles.reasonLabel}>Your prices: </Text>
          {priceText}
        </Text>
      )}

      <View style={styles.buttonRow}>
        <ActionButton
          label="View details"
          variant="secondary"
          onPress={() => product.code && onOpenProduct(product.code)}
          colors={colors}
          accessibilityHint={`Opens the details for ${name}`}
        />
        <ActionButton
          label="Search online"
          variant="secondary"
          onPress={() => searchOnline(product)}
          colors={colors}
          accessibilityHint="Opens a web search for this product. Not a store page."
        />
      </View>
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        “Search online” opens a web search for this product’s name and brand. It isn’t a store page, and
        prices and availability aren’t checked.
      </Text>
      {nearestOnly && (
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          Shown because nothing closer was found. It may taste quite different.
        </Text>
      )}
    </View>
  );
}

/** Cost per 100 g/ml from prices the user entered, for an alternative they've priced (and the scanned product, if priced too). */
function pricedComparison(prices: ReturnType<typeof usePrices>['value']['prices'], alt: OffProduct, scanned: OffProduct): string | undefined {
  const altPrice = alt.code ? prices[alt.code] : undefined;
  if (!altPrice) return undefined;
  const a = valueOf(altPrice, alt);
  if (a.per100 === undefined) return `${formatMoney(altPrice.amount, altPrice.currency)} a pack (pack size not listed).`;
  const own = scanned.code ? prices[scanned.code] : undefined;
  const o = own && own.currency === altPrice.currency ? valueOf(own, scanned) : undefined;
  const altText = `${formatMoney(a.per100, altPrice.currency)} per 100 ${a.unit}`;
  return o?.per100 !== undefined && o.unit === a.unit ? `${altText}, vs ${formatMoney(o.per100, altPrice.currency)} for the scanned product.` : `${altText}.`;
}

const HEALTH_LABEL: Record<HealthComparison['kind'], string> = {
  healthier: 'Healthier',
  same: 'Same score',
  not_healthier: 'Not healthier',
  unknown: 'Can’t compare',
};

function Metric({
  colors,
  label,
  value,
  outOf,
  detail,
  warn,
}: {
  colors: PaletteColors;
  label: string;
  value: number | string;
  outOf?: boolean;
  detail: string;
  warn?: boolean;
}) {
  return (
    <View style={[styles.metric, { backgroundColor: colors.chip }]}>
      <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[typeof value === 'number' ? styles.metricValue : styles.metricWord, { color: colors.text }]}>
        {value}
        {outOf ? <Text style={[styles.metricOutOf, { color: colors.textSecondary }]}> / 100</Text> : null}
      </Text>
      <Text style={[styles.metricDetail, { color: warn ? colors.text : colors.textSecondary }]}>
        {detail}
      </Text>
    </View>
  );
}

// ---------- 1b. The scanned product's own rating (shown under its photo and name) ----------

export function ScannedProductRating({
  product,
  score,
  colors,
}: {
  product: OffProduct;
  score: MacroyumScore;
  colors: PaletteColors;
}) {
  const official = getOfficialNutriScore(product);
  const conflicts = dietFlags(product, useAppPrefs().prefs.diet).filter((f) => f.level === 'conflict');

  return (
    <View style={[styles.card, cardStyle(colors)]}>
      <Text style={[styles.eyebrow, { color: colors.textSecondary }]}>Scanned product rating</Text>
      <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.text }]}>
        Rating for this product
      </Text>

      {/* Macroyum Nutrition Score — always shown, with how much to trust it */}
      <View style={[styles.scoreBox, { backgroundColor: colors.chip }]}>
        <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Macroyum Nutrition Score</Text>
        <ScoreValue score={score} colors={colors} />
      </View>

      {conflicts.length > 0 && (
        <Text style={[styles.body, { color: colors.errorText }]}>
          This product conflicts with your diet & allergy settings ({conflicts.map((f) => f.text.toLowerCase()).join('; ')}). A
          nutrition score doesn’t make it suitable or safe for you.
        </Text>
      )}

      <ScoreFactors score={score} product={product} colors={colors} />
      <DataQuality product={product} score={score} colors={colors} />

      {/* Official Nutri-Score, exactly as Open Food Facts lists it */}
      <View style={styles.ratingBlock}>
        <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Official Nutri-Score (from Open Food Facts)</Text>
        {official.kind === 'grade' ? (
          <NutriScoreRow grade={official.grade} colors={colors} />
        ) : (
          <>
            <Text style={[styles.unavailable, { color: colors.text }]}>
              {official.kind === 'not_applicable' ? 'Not applicable' : 'Not listed'}
            </Text>
            <Text style={[styles.small, { color: colors.textSecondary }]}>
              {official.kind === 'not_applicable'
                ? 'Nutri-Score letters don’t cover this type of product (for example water).'
                : `${describeMissing(official.missing)} The Macroyum score above still works from whatever is available.`}
            </Text>
          </>
        )}
      </View>

      <ScoreMethod score={score} colors={colors} />
    </View>
  );
}

const SOURCE_NOTE: Record<ValueSource, string> = {
  listed: '',
  ingredients: ' (estimated from ingredients)',
  generic: ' (typical value)',
  missing: ' (not listed)',
};

/** Which nutrients pushed the score up or down, using the same values the score used. */
function ScoreFactors({ score, product, colors }: { score: MacroyumScore; product: OffProduct; colors: PaletteColors }) {
  if (score.productType === 'water') {
    return (
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        Plain water gets the best possible score: Nutri-Score rates it as the best drink.
      </Text>
    );
  }
  const amount = (f: ScoreFactor) =>
    f.value === undefined || f.unit === '' ? '' : ` — ${formatNumber(f.value)}${f.unit === '%' ? '%' : ` ${f.unit}`}`;
  const points = (f: ScoreFactor) =>
    f.notCounted === true ? 'not counted' : f.min === f.max ? `${f.min} of ${f.maxPoints} points` : `0–${f.maxPoints} points, unknown`;
  const line = (f: ScoreFactor) => `${f.label}${amount(f)}${SOURCE_NOTE[f.source]}: ${points(f)}`;
  const lowered = score.factors.filter((f) => f.effect === 'adds' && f.max > 0);
  const raised = score.factors.filter((f) => f.effect === 'removes' && f.max > 0 && f.notCounted !== true);
  const none = score.factors.filter((f) => f.max === 0 || f.notCounted === true).map((f) => f.label.toLowerCase());
  const protein = score.factors.find((f) => f.id === 'proteins');

  return (
    <View style={styles.howList}>
      <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
        What affected this score (per {per100Basis(product)})
      </Text>
      {lowered.length > 0 && <Text style={[styles.small, styles.strong, { color: colors.text }]}>Lowered the score</Text>}
      {lowered.map((f) => (
        <Bullet key={f.id} colors={colors}>{line(f)}</Bullet>
      ))}
      {raised.length > 0 && <Text style={[styles.small, styles.strong, { color: colors.text }]}>Raised the score</Text>}
      {raised.map((f) => (
        <Bullet key={f.id} colors={colors}>{line(f)}</Bullet>
      ))}
      {none.length > 0 && (
        <Text style={[styles.small, { color: colors.textSecondary }]}>No effect: {joinLabels(none)}.</Text>
      )}
      {protein?.notCounted && (
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          {protein.notCounted === true
            ? 'Protein wasn’t counted: Nutri-Score ignores protein for foods with many unfavourable points.'
            : 'Protein may not count: that depends on values that aren’t listed.'}
        </Text>
      )}
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        Each factor has a maximum number of points (its weight). Fewer points overall means a better nutrition profile.
      </Text>
    </View>
  );
}

const CONFIDENCE_TEXT: Record<MacroyumScore['confidence'], string> = {
  high: 'High — every value the score needs is listed.',
  medium: 'Medium — some values are estimated or missing, so this score is an estimate.',
  low: 'Low — key information is missing, so this is a provisional score. Treat it as a rough guide only.',
};

/** How much to trust the score, and what's estimated or missing. Missing values are never treated as zero. */
function DataQuality({ product, score, colors }: { product: OffProduct; score: MacroyumScore; colors: PaletteColors }) {
  const code = product.code;
  const fromIngredients = score.factors.filter((f) => f.source === 'ingredients').map((f) => f.label.toLowerCase());
  const fromGeneric = score.factors.filter((f) => f.source === 'generic').map((f) => f.label.toLowerCase());
  return (
    <View style={styles.howList}>
      <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Confidence</Text>
      <Text style={[styles.small, { color: colors.text }]}>{CONFIDENCE_TEXT[score.confidence]}</Text>
      {score.missing.length > 0 && (
        <Text style={[styles.small, { color: colors.text }]}>
          Not listed: {joinLabels(score.missing)}. We don’t guess these: the score covers both the best and worst
          case, which is the range shown.
        </Text>
      )}
      {fromIngredients.length > 0 && (
        <Text style={[styles.small, { color: colors.text }]}>
          Estimated from the ingredient list: {joinLabels(fromIngredients)} (Open Food Facts’ estimate, based on the
          CIQUAL food-composition table).
        </Text>
      )}
      {fromGeneric.length > 0 && score.genericLabel && (
        <Text style={[styles.small, { color: colors.text }]}>
          Typical values used for {joinLabels(fromGeneric)}: the middle value of other “{score.genericLabel}” products in
          Open Food Facts. A generic estimate, not this product’s own label.
        </Text>
      )}
      {score.typeSource === 'assumed' && (
        <Text style={[styles.small, { color: colors.text }]}>
          No food category is listed, so it’s scored as a general food. If it’s a drink, oil or cheese, the real score
          may be quite different.
        </Text>
      )}
      {product.nutrition_data_per?.trim() === 'serving' && (
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          The package lists nutrition per serving; Open Food Facts converted it to per {per100Basis(product)}, which the
          score uses. Per-serving values are shown separately in Nutrition facts.
        </Text>
      )}
      {code && (
        <View style={styles.buttonRow}>
          <ActionButton
            label="Correct this product"
            variant="secondary"
            onPress={() => openUrl(productPageUrl(code))}
            colors={colors}
            accessibilityHint="Opens this product on the Open Food Facts website, where anyone can fix its details"
          />
        </View>
      )}
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        Something wrong or missing? Fixes made on Open Food Facts (free account) show up here on the next scan.
      </Text>
    </View>
  );
}

export const KIND_LABEL: Record<MacroyumScore['kind'], string> = {
  calculated: 'Calculated',
  estimate: 'Estimate',
  provisional: 'Provisional',
};

/** The score, its range when data is missing, its kind and confidence. Shared by the rating and nutrition cards. */
function ScoreValue({ score, colors }: { score: MacroyumScore; colors: PaletteColors }) {
  const ranged = score.min !== score.max;
  const label = `${KIND_LABEL[score.kind]} score ${score.score} out of 100${ranged ? `, likely between ${score.min} and ${score.max}` : ''}, ${score.confidence} confidence`;
  return (
    <View accessible accessibilityLabel={label} style={styles.scoreRing}>
      <Ring fraction={score.score / 100} size={104} stroke={10} color={colors.primary} track={colors.mintSoft} label={label}>
        <CountedScore value={score.score} approximate={ranged} colors={colors} />
      </Ring>
      <View style={styles.scoreSide}>
      <View style={styles.tagRow}>
        <View style={[styles.tag, { backgroundColor: score.kind === 'calculated' ? colors.mintSoft : colors.card }]}>
          <Text style={[styles.tagText, { color: score.kind === 'calculated' ? colors.onMintSoft : colors.text }]}>
            {KIND_LABEL[score.kind]}
          </Text>
        </View>
        <View style={[styles.tag, { backgroundColor: colors.card }]}>
          <Text style={[styles.tagText, { color: colors.text }]}>
            {score.confidence[0].toUpperCase() + score.confidence.slice(1)} confidence
          </Text>
        </View>
      </View>
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        {ranged ? `Likely between ${score.min} and ${score.max}, because some values are missing. ` : ''}
        Scored as: {productTypeLabel(score.productType).toLowerCase()}
        {score.typeSource === 'assumed' ? ' (assumed — no category listed)' : ''}.
      </Text>
      </View>
    </View>
  );
}

function CountedScore({ value, approximate, colors }: { value: number; approximate: boolean; colors: PaletteColors }) {
  const shown = useCountUp(value);
  return (
    <View style={styles.ringCenter}>
      <Text style={[styles.scoreValue, { color: colors.text }]}>
        {approximate ? '≈' : ''}
        {shown}
      </Text>
      <Text style={[styles.metricOutOf, { color: colors.textSecondary }]}>/ 100</Text>
    </View>
  );
}

// ---------- 4. Nutrition facts ----------

export function NutritionFactsSection({
  product,
  colors,
  alternatives,
}: {
  product: OffProduct;
  colors: PaletteColors;
  alternatives: Alternatives;
}) {
  const { state, ranked, ownScore } = alternatives;

  return (
    <Section title="Nutrition facts" colors={colors}>
      <ProductNutritionCard heading="Scanned product" product={product} score={ownScore} colors={colors} />

      {ranked.map((alt, index) => (
        <ProductNutritionCard
          key={alt.product.code}
          heading={
            index === 0
              ? alt.match.level === 'close'
                ? 'Closest taste match'
                : 'Nearest taste alternative'
              : `Taste alternative ${index + 1}`
          }
          product={alt.product}
          score={alt.score}
          colors={colors}
        />
      ))}

      {state.status === 'loading' && (
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          Nutrition facts for taste alternatives will appear here once they’ve loaded.
        </Text>
      )}

      <Text style={[styles.small, { color: colors.textSecondary }]}>
        How the Macroyum Nutrition Score works is explained under “Rating for this product” at the top.{' '}
        {DISCLAIMER}
      </Text>
    </Section>
  );
}

function ProductNutritionCard({
  heading,
  product,
  score,
  colors,
}: {
  heading: string;
  product: OffProduct;
  score: MacroyumScore;
  colors: PaletteColors;
}) {
  const grade = officialNutriScore(product);
  const name = productName(product) ?? 'Name not listed';

  return (
    <View style={[styles.card, cardStyle(colors)]}>
      <Text style={[styles.eyebrow, { color: colors.textSecondary }]}>{heading}</Text>
      <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.text }]}>
        {name}
      </Text>

      <View style={[styles.scoreBox, { backgroundColor: colors.chip }]}>
        <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Macroyum Nutrition Score</Text>
        <ScoreValue score={score} colors={colors} />
        {score.missing.length > 0 && (
          <Text style={[styles.small, { color: colors.textSecondary }]}>Not listed: {joinLabels(score.missing)}.</Text>
        )}
      </View>

      {grade && <NutriScoreRow grade={grade} colors={colors} />}

      <NutritionTable product={product} colors={colors} />
    </View>
  );
}

/** Expandable "How this score works" plus the disclaimer; shown in the scanned product's rating card. */
function ScoreMethod({ score, colors }: { score: MacroyumScore; colors: PaletteColors }) {
  const [open, setOpen] = useState(false);
  const points = score.pointsMin === score.pointsMax ? `${score.pointsMin}` : `${score.pointsMin} to ${score.pointsMax}`;
  return (
    <View style={styles.methodBlock}>
      <PressableScale
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel="How this score works"
        accessibilityState={{ expanded: open }}
        hitSlop={6}
        style={[styles.expandRow]}>
        <Text style={[styles.expandText, { color: colors.brandText }]}>How this score works</Text>
        <SymbolView
          name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }}
          size={16}
          weight="bold"
          tintColor={colors.brandText}
          style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
        />
      </PressableScale>

      {open && (
        <View style={styles.howList}>
          <Bullet colors={colors}>
            One method for every food: Macroyum works out Nutri-Score 2023 points from the nutrients per 100 g (or
            100 ml for drinks), the same system behind the official A–E letter.
          </Bullet>
          <Bullet colors={colors}>
            Factors and their weights (most points each can add or remove): energy up to 10, sugars up to 15, saturated
            fat up to 10 and salt up to 20 lower the score; protein up to 7, fiber up to 5, and fruit, vegetables and
            legumes up to 5 raise it.
          </Bullet>
          <Bullet colors={colors}>
            Different kinds of food use their own tables, so they’re judged fairly: drinks have stricter sugar and
            energy limits, cheese always counts its protein, and oils, nuts and seeds are judged on the share of
            saturated fat instead of total calories. Health is only compared between foods of the same kind.
          </Bullet>
          <Bullet colors={colors}>
            Points become 0–100 with one fixed formula: {SCORE_FORMULA.text}. This product: {points} points → {score.min === score.max ? score.score : `${score.min}–${score.max}`}.
          </Bullet>
          <Bullet colors={colors}>
            Missing data: each value comes from the label first, then Open Food Facts’ estimate from the ingredients
            (CIQUAL food-composition data), then typical values for the same specific kind of food. Anything still
            missing is never counted as zero; the score covers the best and worst case and shows that range, with
            lower confidence.
          </Bullet>
          <Bullet colors={colors}>
            This is a nutrition score only. It isn’t medical advice, it says nothing about taste, and it doesn’t check
            allergens — see “For you” for your diet and allergy settings.
          </Bullet>
          <Bullet colors={colors}>
            The official Nutri-Score letter is shown separately, exactly as Open Food Facts lists it.
          </Bullet>
        </View>
      )}

      <Text style={[styles.small, { color: colors.textSecondary }]}>{DISCLAIMER}</Text>
    </View>
  );
}

// ---------- Helpers ----------

const COMPARED: { key: string; label: string; better: 'lower' | 'higher'; unit: string; minDiff: number }[] = [
  { key: 'sugars_100g', label: 'sugar', better: 'lower', unit: 'g', minDiff: 1 },
  { key: 'saturated-fat_100g', label: 'saturated fat', better: 'lower', unit: 'g', minDiff: 0.5 },
  { key: 'salt_100g', label: 'salt', better: 'lower', unit: 'g', minDiff: 0.1 },
  { key: 'energy-kcal_100g', label: 'energy', better: 'lower', unit: 'kcal', minDiff: 10 },
  { key: 'fiber_100g', label: 'fiber', better: 'higher', unit: 'g', minDiff: 0.5 },
  { key: 'proteins_100g', label: 'protein', better: 'higher', unit: 'g', minDiff: 1 },
];

const DIMENSION_NAME = {
  flavor: 'flavor',
  seasoning: 'seasoning',
  texture: 'texture',
  preparation: 'preparation',
} as const;

/** Taste explanation with concrete traits; wording follows the match level so a weak match is never called similar. */
function buildTasteReason(match: TasteMatch): string {
  const traits = [...match.shared.map((s) => s.toLowerCase()), ...match.sharedLevels];
  const shared = traits.length ? joinLabels(traits) : '';
  let text: string;
  switch (match.level) {
    case 'close':
      text = `Likely a similar taste — both are ${shared}.`;
      break;
    case 'partial':
      text = shared ? `Partly similar — both are ${shared}.` : 'Partly similar.';
      break;
    case 'weak':
      text = shared ? `Probably tastes different; only ${shared} in common.` : 'Probably tastes different.';
      break;
    default:
      text = shared
        ? `Taste data is missing for one of the products; the only overlap we can see is ${shared}.`
        : 'Taste data is missing, so this is a rough estimate based on the kind of food.';
  }
  if (match.extra.length) text += ` It’s also ${joinLabels(match.extra)}.`;
  if (match.conflicts.length) text += ` Differences: ${match.conflicts.join('; ')}.`;
  if (match.unknownDimensions.length)
    text += ` Its ${match.unknownDimensions.map((d) => DIMENSION_NAME[d]).join(' and ')} isn’t listed, so that part is unknown.`;
  if (match.broader) text += ' Found outside this product’s own category, so it’s a broader match.';
  return text;
}

/** Nutrition explanation only. Says "healthier" only when the scores support it. */
function buildNutritionReason(scanned: OffProduct, alt: OffProduct, health: HealthComparison, basis: string): string {
  if (health.kind === 'unknown') return `Can’t say whether it’s healthier: ${health.reason}.`;
  if (health.kind === 'same') return `Same Macroyum Nutrition Score as the scanned product (${health.alt}/100).`;
  if (health.kind === 'not_healthier') {
    return `Not healthier: Macroyum Nutrition Score ${health.alt}/100 vs ${health.own}/100 for the scanned product.`;
  }

  const improvements: { text: string; strength: number }[] = [];
  for (const n of COMPARED) {
    const a = readNutrient(scanned.nutriments, n.key);
    const b = readNutrient(alt.nutriments, n.key);
    if (a === undefined || b === undefined) continue;
    const diff = n.better === 'lower' ? a - b : b - a;
    if (diff < n.minDiff || (a > 0 && diff / a < 0.1)) continue;
    improvements.push({
      text: `${n.better === 'lower' ? 'less' : 'more'} ${n.label} (${formatNumber(b)} ${n.unit} vs ${formatNumber(a)} ${n.unit})`,
      strength: a > 0 ? diff / a : 1,
    });
  }
  improvements.sort((x, y) => y.strength - x.strength);

  const lead = `Healthier: Macroyum Nutrition Score ${health.alt}/100 vs ${health.own}/100.`;
  if (improvements.length) {
    const text = improvements
      .slice(0, 2)
      .map((i) => i.text)
      .join(' and ');
    return `${lead} ${text.charAt(0).toUpperCase()}${text.slice(1)} per ${basis}.`;
  }
  return `${lead} No single listed nutrient differs much.`;
}

/** Per-100 g comparison on each nutrient the user chose as a goal. Missing values are said, not guessed. */
function goalComparisons(scanned: OffProduct, alt: OffProduct, diet: Diet): { text: string; better: boolean }[] {
  return GOALS.filter((g) => diet.goals.includes(g.id)).map((g) => {
    const a = readNutrient(scanned.nutriments, g.key);
    const b = readNutrient(alt.nutriments, g.key);
    const name = g.label.replace(/^(Less|More|Fewer) /, '');
    if (a === undefined || b === undefined) return { text: `${name} not listed for ${b === undefined ? 'this product' : 'the scanned product'}`, better: false };
    const better = g.better === 'lower' ? b < a : b > a;
    const word = b === a ? 'same' : better ? (g.better === 'lower' ? 'less' : 'more') : g.better === 'lower' ? 'more' : 'less';
    return { text: `${name} ${formatNumber(b)} ${g.unit} vs ${formatNumber(a)} ${g.unit} (${word})`, better };
  });
}

function DietFlagList({ flags, colors }: { flags: DietFlag[]; colors: PaletteColors }) {
  return (
    <View style={styles.howList}>
      {flags.map((f) => (
        <View key={f.text} style={styles.iconRow} accessible accessibilityLabel={`${f.level === 'ok' ? 'Fits' : f.level}: ${f.text}`}>
          <StatusIcon status={f.level} color={f.level === 'conflict' ? colors.errorText : colors.brandText} />
          <Text style={[styles.small, styles.iconRowText, { color: f.level === 'conflict' ? colors.errorText : colors.text }]}>{f.text}</Text>
        </View>
      ))}
    </View>
  );
}

/** One line per household member with something set (Household screen), using the same checks as the user's own. */
function HouseholdChecks({ product, colors }: { product: OffProduct; colors: PaletteColors }) {
  const members = useHousehold().value.members.filter((m) => hasRules(m.diet));
  if (members.length === 0) return null;
  return (
    <View style={styles.howList}>
      <Text accessibilityRole="header" style={[styles.small, styles.householdTitle, { color: colors.text }]}>Your household</Text>
      {members.map((m) => {
        const { level, lines } = memberCheck(product, m);
        const tint = level === 'conflict' ? colors.errorText : colors.brandText;
        return (
          <View key={m.id} style={styles.iconRow} accessible accessibilityLabel={`${m.name}: ${lines.join('. ')}`}>
            <StatusIcon status={level} color={tint} />
            <Text style={[styles.small, styles.iconRowText, { color: level === 'conflict' ? colors.errorText : colors.text }]}>
              <Text style={styles.householdName}>{m.name}: </Text>
              {lines.join(' · ')}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** How the scanned product fits the user's own preferences. Hidden when none are set. */
export function DietCard({ product, colors, onEdit }: { product: OffProduct; colors: PaletteColors; onEdit: () => void }) {
  const diet = useAppPrefs().prefs.diet;
  if (!hasDiet(diet)) {
    return (
      <View style={[styles.card, cardStyle(colors)]}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Diet & allergies</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Optional: set vegetarian or vegan, allergens to avoid, or nutrient goals to get flags here and filtered alternatives.
        </Text>
        <HouseholdChecks product={product} colors={colors} />
        <View style={styles.buttonRow}>
          <ActionButton label="Set preferences" variant="secondary" onPress={onEdit} colors={colors} />
        </View>
      </View>
    );
  }
  const flags = dietFlags(product, diet);
  const goals = GOALS.filter((g) => diet.goals.includes(g.id));
  return (
    <View style={[styles.card, cardStyle(colors)]}>
      <Text style={[styles.eyebrow, { color: colors.textSecondary }]}>Your preferences</Text>
      <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.text }]}>For you</Text>
      {flags.length > 0 && <DietFlagList flags={flags} colors={colors} />}
      {goals.length > 0 && (
        <View style={styles.howList}>
          {goals.map((g) => {
            const v = readNutrient(product.nutriments, g.key);
            return (
              <Text key={g.id} style={[styles.small, { color: colors.text }]}>
                {g.label}: {v === undefined ? 'not listed' : `${formatNumber(v)} ${g.unit} per ${per100Basis(product)}`}
              </Text>
            );
          })}
        </View>
      )}
      <HouseholdChecks product={product} colors={colors} />
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        Based on your own settings and what Open Food Facts lists, which can be incomplete. Missing information is
        never treated as safe. Not medical or allergy advice — ingredients can change, so always check the package
        label.
      </Text>
      <View style={styles.buttonRow}>
        <ActionButton label="Edit preferences" variant="secondary" onPress={onEdit} colors={colors} />
      </View>
    </View>
  );
}

async function openUrl(url: string) {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url).catch(() => {});
  }
}

function productName(product: OffProduct): string | undefined {
  return cleanText(product.product_name) ?? cleanText(product.product_name_en);
}

/** Opens a plain web search for the product's name and brand (not a store page). */
async function searchOnline(product: OffProduct) {
  const name = productName(product) ?? '';
  const brand = cleanText(product.brands?.split(',')[0]);
  const query = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} ${brand}` : name;
  const url = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url).catch(() => {});
  }
}

function joinNames(names: string[]) {
  return names.length > 1 ? `${names[0]} (then ${names.slice(1).join(', ')})` : (names[0] ?? 'this category');
}

function altErrorText(kind: LookupErrorKind) {
  switch (kind) {
    case 'offline':
      return 'We couldn’t reach Open Food Facts. Check your internet connection and try again.';
    case 'timeout':
      return 'Open Food Facts took too long to answer. Try again in a moment.';
    case 'rate_limited':
      return 'Open Food Facts limits how many searches an app can make each minute. Wait a minute, then try again.';
    default:
      return 'Open Food Facts sent an unexpected response. Try again in a moment.';
  }
}

function cardStyle(colors: PaletteColors) {
  return {
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    boxShadow: `0 4px 14px ${colors.shadow}`,
  };
}

function Section({ title, colors, children }: { title: string; colors: PaletteColors; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function InfoCard({ colors, children }: { colors: PaletteColors; children: ReactNode }) {
  return (
    <View style={[styles.infoCard, { backgroundColor: colors.chip, borderColor: colors.cardBorder }]}>
      <SymbolView name={{ ios: 'info.circle', android: 'info', web: 'info' }} size={18} tintColor={colors.text} />
      <Text style={[styles.body, styles.shrink, { color: colors.text }]}>{children}</Text>
    </View>
  );
}

function Bullet({ colors, children }: { colors: PaletteColors; children: ReactNode }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={[styles.body, { color: colors.text }]}>•</Text>
      <Text style={[styles.body, styles.shrink, { color: colors.text }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  iconRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  iconRowText: { flex: 1 },
  section: {
    gap: Spacing.three,
  },
  sectionTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.two + 2,
  },
  cardTitle: {
    fontSize: 19,
    lineHeight: 25,
    fontWeight: '700',
  },
  eyebrow: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  small: {
    fontSize: 13,
    lineHeight: 19,
  },
  reasonLabel: {
    fontWeight: '700',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  tag: {
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: {
    fontSize: 13,
    fontWeight: '600',
  },
  metricWord: {
    fontSize: 19,
    lineHeight: 30,
    fontWeight: '700',
  },
  shrink: {
    flexShrink: 1,
  },
  topBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
  },
  topBadgeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  altHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  altImage: {
    width: 76,
    height: 76,
    borderRadius: 16,
  },
  altTitleBlock: {
    flex: 1,
    gap: 2,
  },
  altName: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  metricRow: {
    flexDirection: 'row',
    gap: Spacing.two + 2,
  },
  metric: {
    flex: 1,
    borderRadius: 16,
    padding: Spacing.three,
    gap: 2,
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 26,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metricOutOf: {
    fontSize: 14,
    fontWeight: '600',
  },
  metricDetail: {
    fontSize: 13,
    fontWeight: '600',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: Spacing.two + 2,
    marginTop: Spacing.one,
  },
  infoCard: {
    flexDirection: 'row',
    gap: Spacing.three,
    padding: Spacing.three + 2,
    borderRadius: 20,
    borderWidth: 1,
  },
  scoreBox: {
    borderRadius: 16,
    padding: Spacing.three,
    gap: Spacing.one + 2,
  },
  scoreRing: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  scoreSide: { flex: 1, gap: Spacing.two },
  ringCenter: { alignItems: 'center' },
  scoreValue: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  unavailable: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  },
  strong: {
    fontWeight: '600',
  },
  expandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
  },
  expandText: {
    fontSize: 16,
    fontWeight: '600',
  },
  householdTitle: { fontWeight: '700', marginTop: Spacing.one },
  householdName: { fontWeight: '700' },
  howList: {
    gap: Spacing.two,
  },
  methodBlock: {
    gap: Spacing.two,
  },
  ratingBlock: {
    gap: Spacing.one + 2,
  },
  bulletRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
