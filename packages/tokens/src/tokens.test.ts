import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { colors, darkColors } from './index.js';

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const css = readFileSync(join(__dirname, '..', 'tokens.css'), 'utf8');
const [light, dark] = css.split("[data-theme='dark']");

describe('tokens.css', () => {
  it.each(Object.entries(colors))('light: --color-%s matches', (name, value) => {
    expect(light).toContain(`--color-${kebab(name)}: ${value};`);
  });
  it.each(Object.entries(darkColors))('dark: --color-%s matches', (name, value) => {
    expect(dark).toContain(`--color-${kebab(name)}: ${value};`);
  });
});

/** WCAG relative luminance contrast. */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe.each([
  ['light', colors],
  ['dark', darkColors],
] as const)('%s contrast (WCAG AA, 4.5:1)', (_, p) => {
  it.each(['ink', 'body', 'muted', 'emberText'] as const)('%s on surface and ground', (k) => {
    expect(contrast(p[k], p.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p[k], p.ground)).toBeGreaterThanOrEqual(4.5);
  });
  it('onInk on ink', () => expect(contrast(p.onInk, p.ink)).toBeGreaterThanOrEqual(4.5));
  it('white on danger', () => expect(contrast('#FFFFFF', p.danger)).toBeGreaterThanOrEqual(4.5));
  it('emberDeep on emberSoft', () => expect(contrast(p.emberDeep, p.emberSoft)).toBeGreaterThanOrEqual(4.5));
  it('success and warning on their soft backgrounds', () => {
    expect(contrast(p.success, p.successSoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.warning, p.warningSoft)).toBeGreaterThanOrEqual(4.5);
  });
});
