import { colors, coverColors, radius, spacing } from '@pods/tokens';

export { colors, coverColors, radius, spacing };

/** Lato faces loaded in app/_layout.tsx. React Native needs one family name per weight. */
export const fonts = {
  regular: 'Lato_400Regular',
  italic: 'Lato_400Regular_Italic',
  bold: 'Lato_700Bold',
  black: 'Lato_900Black',
} as const;
