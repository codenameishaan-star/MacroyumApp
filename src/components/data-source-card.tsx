import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Card, StatusIcon } from '@/components/ui';
import { Type, type PaletteColors } from '@/constants/macroyum-palette';
import { Spacing } from '@/constants/theme';
import type { OffProduct } from '@/lib/open-food-facts';
import { correctionLinks, dataIssues, fieldSources, type FieldStatus } from '@/lib/product-quality';

const STATUS_TEXT: Record<FieldStatus, string> = {
  checked: 'Checked against package photos',
  contributed: 'Added by contributors, not checked',
  missing: 'Not listed',
};

/**
 * Where this product's information comes from, what's missing, values that don't add up,
 * and how to correct it at the source (Open Food Facts keeps every edit in its history,
 * so nothing is overwritten without a record).
 */
export function DataSourceCard({ product, barcode, colors }: { product: OffProduct; barcode: string; colors: PaletteColors }) {
  const [open, setOpen] = useState(false);
  const { checked, fields, lastUpdated } = fieldSources(product);
  const issues = dataIssues(product, barcode);
  const missing = fields.filter((f) => f.status === 'missing');
  const links = correctionLinks(product.code ?? barcode);

  return (
    <Card colors={colors}>
      <Text accessibilityRole="header" style={[Type.subheading, { color: colors.text }]}>About this product’s data</Text>
      <Text style={[Type.small, { color: colors.textSecondary }]}>
        {`From Open Food Facts${lastUpdated ? `, last updated ${lastUpdated.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}` : ''}. `}
        {checked ? 'A moderator checked it against the package photos.' : 'Entered by volunteers from the package; not checked by a moderator.'}
        {missing.length > 0 ? ` Not listed: ${missing.map((f) => f.label.toLowerCase()).join(', ')}.` : ''}
      </Text>

      {issues.length > 0 && (
        <View style={[styles.issues, { borderColor: colors.errorText }]} accessible accessibilityLabel={`Possible data problems: ${issues.join(' ')}`}>
          <View style={styles.row}>
            <StatusIcon status="caution" color={colors.errorText} size={14} />
            <Text style={[Type.small, styles.bold, { color: colors.errorText }]}>Some values may be wrong</Text>
          </View>
          {issues.map((i) => (
            <Text key={i} style={[Type.small, { color: colors.text }]}>{`• ${i}`}</Text>
          ))}
          <Text style={[Type.small, { color: colors.textSecondary }]}>Check the package label before relying on these numbers.</Text>
        </View>
      )}

      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        style={styles.toggle}>
        <Text style={[Type.small, styles.link, { color: colors.brandText }]}>{open ? 'Hide details' : 'Show where each detail comes from'}</Text>
      </Pressable>
      {open &&
        fields.map((f) => (
          <View key={f.label} style={styles.field} accessible accessibilityLabel={`${f.label}: ${STATUS_TEXT[f.status]}${f.detail ? `. ${f.detail}` : ''}`}>
            <Text style={[Type.small, styles.bold, styles.fieldLabel, { color: colors.text }]}>{f.label}</Text>
            <View style={styles.flex}>
              <Text style={[Type.small, { color: f.status === 'missing' ? colors.textSecondary : colors.text }]}>{STATUS_TEXT[f.status]}</Text>
              {f.detail && <Text style={[Type.small, { color: colors.textSecondary }]}>{f.detail}</Text>}
            </View>
          </View>
        ))}

      <Text style={[Type.small, { color: colors.textSecondary }]}>
        Something wrong — name, nutrition, serving size, photo, or a different product for this barcode? Correct it on Open Food Facts (free account).
        Edits are reviewed by the community and every version is kept, so the original isn’t lost. Macroyum shows the update once it’s saved there.
      </Text>
      <ActionButton label="Correct this product" variant="secondary" accessibilityHint="Opens the Open Food Facts edit page for this product" onPress={() => void WebBrowser.openBrowserAsync(links.edit)} colors={colors} />
      <Pressable onPress={() => void WebBrowser.openBrowserAsync(links.page)} accessibilityRole="link" hitSlop={8} style={styles.toggle}>
        <Text style={[Type.small, styles.link, { color: colors.brandText }]}>View or report it on Open Food Facts</Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  issues: { borderLeftWidth: 3, paddingLeft: Spacing.two, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bold: { fontWeight: '600' },
  link: { textDecorationLine: 'underline', fontWeight: '600' },
  toggle: { minHeight: 44, justifyContent: 'center' },
  field: { flexDirection: 'row', gap: Spacing.two },
  fieldLabel: { width: 110 },
  flex: { flex: 1 },
});
