import { StyleSheet } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * Macroyum design tokens — one source for every screen.
 * Deep aubergine as the brand colour, a pale warm lavender background, and a vivid lime
 * accent kept for key actions (always as a fill with dark text — lime is too light for text or icons).
 * Text/background pairs meet WCAG AA (>= 4.5:1).
 */
export const Palette = {
  light: {
    background: '#F7F2F9', // pale warm lavender
    backgroundWash: 'linear-gradient(180deg, rgba(74, 31, 79, 0.06) 0%, rgba(247, 242, 249, 0) 100%)',
    card: '#FFFFFF',
    cardBorder: '#E6DCEC',
    text: '#21172A',
    textSecondary: '#5D4F68',
    brandText: '#4A1F4F',
    primary: '#4A1F4F', // aubergine
    onPrimary: '#FFFFFF',
    onPrimarySecondary: '#E4D5E8',
    accent: '#B9E24B', // lime
    onAccent: '#1C2209',
    citrusGradient: 'none',
    heroBase: '#4A1F4F',
    heroGradient: 'none',
    onHero: '#FFFFFF',
    onHeroMuted: '#E4D5E8',
    heroEyebrow: '#D4F08A',
    leaf: 'rgba(255, 255, 255, 0.08)',
    chip: '#F0E8F4',
    chipBorder: '#E1D4E9',
    chipText: '#382940',
    emptyArt: '#EDE3F2',
    shadow: 'rgba(54, 24, 60, 0.14)',
    shadowSoft: 'rgba(54, 24, 60, 0.06)',
    errorText: '#A11F2E',
    errorBackground: '#FCE8EA',
    successText: '#2D6619',
    successBackground: '#EAF5DC',
  },
  dark: {
    background: '#151018',
    backgroundWash: 'linear-gradient(180deg, rgba(185, 140, 200, 0.10) 0%, rgba(21, 16, 24, 0) 100%)',
    card: '#201823',
    cardBorder: '#342A3A',
    text: '#F4EEF7',
    textSecondary: '#BFB1C9',
    brandText: '#DDBDE4',
    primary: '#6E3A76',
    onPrimary: '#FFFFFF',
    onPrimarySecondary: '#E4D5E8',
    accent: '#C3EA5A',
    onAccent: '#1A1F08',
    citrusGradient: 'none',
    heroBase: '#3A1840',
    heroGradient: 'none',
    onHero: '#FFFFFF',
    onHeroMuted: '#E4D5E8',
    heroEyebrow: '#D4F08A',
    leaf: 'rgba(255, 255, 255, 0.06)',
    chip: '#2A2030',
    chipBorder: '#3C3043',
    chipText: '#EBDFF1',
    emptyArt: '#2C2232',
    shadow: 'rgba(0, 0, 0, 0.45)',
    shadowSoft: 'rgba(0, 0, 0, 0.28)',
    errorText: '#FFB3B8',
    errorBackground: '#3D1A20',
    successText: '#B9E08F',
    successBackground: '#1E2E14',
  },
} as const;

export type PaletteColors = (typeof Palette)['light' | 'dark'];

export function usePalette(): PaletteColors {
  const scheme = useColorScheme();
  return Palette[scheme === 'dark' ? 'dark' : 'light'];
}

/** Type scale: refined headings (no heavy weights), comfortable body text. */
export const Type = StyleSheet.create({
  display: { fontSize: 32, lineHeight: 38, fontWeight: '600', letterSpacing: -0.5 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '600', letterSpacing: -0.4 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2 },
  subheading: { fontSize: 17, lineHeight: 23, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' },
});

export const Radius = { sm: 12, md: 16, lg: 22, pill: 999 } as const;

/** A card surface: background, hairline border and a soft brand-tinted shadow. */
export function cardSurface(colors: PaletteColors) {
  return { backgroundColor: colors.card, borderColor: colors.cardBorder, boxShadow: `0 4px 14px ${colors.shadowSoft}` } as const;
}
