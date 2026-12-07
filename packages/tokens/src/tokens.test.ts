import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { colors } from './index.js';

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

describe('tokens.css', () => {
  const css = readFileSync(join(__dirname, '..', 'tokens.css'), 'utf8');
  it.each(Object.entries(colors))('defines --color-%s with the same value', (name, value) => {
    expect(css).toContain(`--color-${kebab(name)}: ${value};`);
  });
});
