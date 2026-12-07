/**
 * Pods design tokens. Source: the "Design System" artboard of the Pods Design canvas.
 * tokens.css mirrors these values for Tailwind; tokens.test.ts keeps the two in sync.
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
} as const;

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
