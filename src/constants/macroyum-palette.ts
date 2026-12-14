import { StyleSheet } from 'react-native';


/**
 * Macroyum design tokens — one source for every screen. White with hints of mint, always light.
 * Mint (`primary`) is for fills without text, icons, borders and large bold button labels only:
 * white on mint is 3.3:1, which passes for large text and icons but not for small text. Small text
 * on a coloured fill uses `mintSoft` + `onMintSoft`. tests/palette.test.js checks every pair.
 */
const Light = {
  background: '#FFFFFF',
  backgroundWash: 'linear-gradient(180deg, rgba(18, 161, 116, 0.07) 0%, rgba(255, 255, 255, 0) 100%)',
  card: '#FFFFFF',
  cardBorder: '#E3F1EB',
  text: '#14211C',
  textSecondary: '#52645C',
  brandText: '#0B6B4F', // dark mint: links, icons and text in the brand colour
  primary: '#12A174', // mint
  onPrimary: '#FFFFFF', // large bold text and icons only
  mintSoft: '#D5F5E8',
  onMintSoft: '#0B5C44',
  ringStart: '#7BE6BD',
  ringEnd: '#12A174',
  fieldLine: '#6F8A7F', // input underline (3:1 against white)
  chip: '#EEF9F4',
  chipBorder: '#D3EFE3',
  chipText: '#1F3A30',
  emptyArt: '#E6F7EF',
  shadow: 'rgba(16, 80, 60, 0.12)',
  shadowSoft: 'rgba(16, 80, 60, 0.06)',
  errorText: '#A11F2E',
  errorBackground: '#FCE8EA',
  successText: '#2D6619',
  successBackground: '#EAF5DC',
} as const;

/** Kept as an object so the palette test can read it. */
export const Palette = { light: Light } as const;

export type PaletteColors = typeof Light;

/** The app is always white, whatever the phone's appearance setting. */
export function usePalette(): PaletteColors {
  return Light;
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
