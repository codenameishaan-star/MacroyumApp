import { StyleSheet, Text, View } from 'react-native';

import type { PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import { getOfficialNutriScore } from '@/lib/macroyum-score';
import { NUTRITION_FACTS, type OffNutriments, type OffProduct } from '@/lib/open-food-facts';

/** Nutrition facts table: only nutrients present in the data, with units and basis. */
export function NutritionTable({ product, colors }: { product: OffProduct; colors: PaletteColors }) {
  const n = product.nutriments;
  const rows = NUTRITION_FACTS.map((nutrient) => ({
    ...nutrient,
    per100: readNutrient(n, `${nutrient.key}_100g`),
    perServing: readNutrient(n, `${nutrient.key}_serving`),
  })).filter((row) => row.per100 !== undefined || row.perServing !== undefined);

  if (rows.length === 0) {
    return (
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Nutrition facts aren’t available for this product yet. Check the package label.
      </Text>
    );
  }

  const has100 = rows.some((r) => r.per100 !== undefined);
  const hasServing = rows.some((r) => r.perServing !== undefined);
  const servingSize = cleanText(product.serving_size);

  return (
    <View>
      <View style={[styles.row, styles.header, { borderColor: colors.cardBorder }]}>
        <Text style={[styles.label, styles.headText, { color: colors.textSecondary }]}>Nutrient</Text>
        {has100 && (
          <Text style={[styles.value, styles.headText, { color: colors.textSecondary }]}>
            Per {per100Basis(product)}
          </Text>
        )}
        {hasServing && (
          <Text style={[styles.value, styles.headText, { color: colors.textSecondary }]}>
            {servingSize ? `Per serving (${servingSize})` : 'Per serving'}
          </Text>
        )}
      </View>
      {rows.map((row, index) => (
        <View
          key={row.key}
          style={[
            styles.row,
            index < rows.length - 1 && {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderColor: colors.cardBorder,
            },
          ]}>
          <Text
            style={[
              styles.label,
              row.indent && styles.indent,
              { color: row.indent ? colors.textSecondary : colors.text },
            ]}>
            {row.label}
          </Text>
          {has100 && <Text style={[styles.value, { color: colors.text }]}>{formatAmount(row.per100, row.unit)}</Text>}
          {hasServing && (
            <Text style={[styles.value, { color: colors.text }]}>{formatAmount(row.perServing, row.unit)}</Text>
          )}
        </View>
      ))}
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        “—” means the value isn’t listed. Values as recorded in Open Food Facts.
      </Text>
    </View>
  );
}

// ---------- Official Nutri-Score ----------

export const NUTRI_COLORS: Record<string, { bg: string; fg: string }> = {
  a: { bg: '#038141', fg: '#FFFFFF' },
  b: { bg: '#85BB2F', fg: '#1A2A07' },
  c: { bg: '#FECB02', fg: '#2B2200' },
  d: { bg: '#EE8100', fg: '#2A1500' },
  e: { bg: '#E63E11', fg: '#FFFFFF' },
};

/** The product's official Nutri-Score grade, only if the data has a real A–E value. */
export function officialNutriScore(product: OffProduct): string | undefined {
  const official = getOfficialNutriScore(product);
  return official.kind === 'grade' ? official.grade : undefined;
}

export function NutriScoreRow({ grade, colors }: { grade: string; colors: PaletteColors }) {
  const c = NUTRI_COLORS[grade];
  return (
    <View style={styles.nutriRow}>
      <View
        style={[styles.nutriBadge, { backgroundColor: c.bg }]}
        accessible
        accessibilityLabel={`Official Nutri-Score ${grade.toUpperCase()}`}>
        <Text style={[styles.nutriLetter, { color: c.fg }]}>{grade.toUpperCase()}</Text>
      </View>
      <Text style={[styles.small, styles.shrink, { color: colors.textSecondary }]}>
        Official Nutri-Score: a general A–E rating of overall nutritional quality. Not personal dietary
        advice.
      </Text>
    </View>
  );
}

// ---------- Helpers ----------

export function cleanText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function isLiquid(product: OffProduct): boolean {
  const unit = product.product_quantity_unit?.toLowerCase();
  if (unit === 'ml' || unit === 'cl' || unit === 'l') return true;
  return /\b\d+([.,]\d+)?\s?(ml|cl|l)\b/i.test(product.quantity ?? '');
}

/** "100 g" or "100 ml", the basis Open Food Facts uses for `_100g` values. */
export function per100Basis(product: OffProduct): string {
  return isLiquid(product) ? '100 ml' : '100 g';
}

export function readNutrient(n: OffNutriments | undefined, key: string): number | undefined {
  const raw = n?.[key];
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export function formatNumber(value: number): string {
  const decimals = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2;
  return `${Number(value.toFixed(decimals))}`;
}

function formatAmount(value: number | undefined, unit: string): string {
  return value === undefined ? '—' : `${formatNumber(value)} ${unit}`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.two + 2,
    gap: Spacing.two,
  },
  header: {
    borderBottomWidth: 1.5,
    paddingTop: 0,
  },
  headText: {
    fontSize: 13,
    fontWeight: '600',
  },
  label: {
    flex: 1.3,
    fontSize: 16,
    fontWeight: '600',
  },
  indent: {
    paddingLeft: Spacing.three,
    fontWeight: '500',
  },
  value: {
    flex: 1,
    fontSize: 16,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: Spacing.two,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  small: {
    fontSize: 13,
    lineHeight: 19,
  },
  shrink: {
    flexShrink: 1,
  },
  nutriRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  nutriBadge: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nutriLetter: {
    fontSize: 28,
    fontWeight: '700',
  },
});
