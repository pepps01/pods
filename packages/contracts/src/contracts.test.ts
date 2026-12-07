import { describe, expect, it } from 'vitest';
import { CursorQuery, Money } from './index.js';

describe('contracts', () => {
  it('defaults and coerces the cursor limit', () => {
    expect(CursorQuery.parse({})).toEqual({ limit: 20 });
    expect(CursorQuery.parse({ limit: '50' }).limit).toBe(50);
    expect(() => CursorQuery.parse({ limit: 500 })).toThrow();
  });

  it('only accepts integer minor units for money', () => {
    expect(Money.parse({ amountMinor: '20000', currency: 'NGN' }).amountMinor).toBe('20000');
    expect(() => Money.parse({ amountMinor: '200.5', currency: 'NGN' })).toThrow();
  });
});
