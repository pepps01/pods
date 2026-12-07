/**
 * Pods design tokens. Source: the "Design System" artboard of the Pods Design canvas.
 * tokens.css mirrors these values for Tailwind; tokens.test.ts keeps the two in sync.
 *
 * Names are roles, not hues: in dark mode `ink` (main text, primary buttons) turns light and
 * `surface` turns dark. `night` is the reader's background and stays dark in both modes.
 */
export const colors = {
  ink: '#121212',
  night: '#0E0D0C',
  ember: '#FF5A36',
  emberText: '#B8381A',
  emberSoft: '#FFE3DB',
  emberDeep: '#8F2A10',
  ground: '#F5F4F1',
  surface: '#FFFFFF',
  line: '#E7E5E1',
  lineStrong: '#CFCBC4',
  muted: '#6B6862',
  body: '#3A3835',
  chip: '#EDEBE7',
  /** Text on an `ink` background (primary buttons). */
  onInk: '#FFFFFF',
  /** Destructive buttons; white text on top in both modes. */
  danger: '#B8381A',
  success: '#1F6B4F',
  successSoft: '#E3F1EA',
  warning: '#7A5200',
  warningSoft: '#FFF1D6',
} as const;

export type Palette = { readonly [K in keyof typeof colors]: string };

/** Dark mode. Same roles; text contrast is at least 4.5:1 on `surface` and `ground`. */
export const darkColors: Palette = {
  ink: '#F2F0EC',
  night: '#0E0D0C',
  ember: '#FF5A36',
  emberText: '#FF8466',
  emberSoft: '#3B1D14',
  emberDeep: '#FFB8A3',
  ground: '#121110',
  surface: '#1C1B19',
  line: '#2E2C29',
  lineStrong: '#45423D',
  muted: '#A29E97',
  body: '#D9D6D0',
  chip: '#2A2825',
  onInk: '#121212',
  danger: '#C2401F',
  success: '#7FD8AE',
  successSoft: '#15301F',
  warning: '#F2C46B',
  warningSoft: '#3A2C0E',
};

export type ColorScheme = 'light' | 'dark';
export const palette = (scheme: ColorScheme): Palette => (scheme === 'dark' ? darkColors : colors);

/** Default story covers: deep tones so white titles always pass contrast. */
export const coverColors = ['#1F3A5F', '#2F5D50', '#6A3B5C', '#8A4B2A', '#3D3A6B', '#121212'] as const;

export const font = {
  family: 'Lato',
  weights: { regular: 400, bold: 700, black: 900 },
  reader: { size: 24, lineHeight: 36 },
} as const;

export const radius = { tile: 14, card: 20, pill: 9999 } as const;

export const spacing = { unit: 4, gutter: 16, touchTarget: 44 } as const;

export const motion = { segmentSlideMs: 220 } as const;

export type ColorToken = keyof typeof colors;
