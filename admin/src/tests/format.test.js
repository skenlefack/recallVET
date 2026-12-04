import { describe, it, expect } from 'vitest';
import { formatMoney, formatDate, isUnlimited } from '../utils/format';

describe('format helpers', () => {
  it('shows an amount in its own currency', () => {
    expect(formatMoney(15000, 'XAF', 'fr')).toMatch(/^15\s000\sFCFA$/);
    expect(formatMoney(49, 'EUR', 'en')).toBe('€49');
    expect(formatMoney(null, 'USD', 'en')).toBe('$0');
  });

  it('formats API dates without shifting the day', () => {
    expect(formatDate('2026-12-03', 'fr')).toBe('03/12/2026');
    expect(formatDate('2026-12-03T00:00:00.000Z', 'fr')).toBe('03/12/2026');
    expect(formatDate(null, 'fr')).toBe('-');
  });

  it('treats NULL and negative plan limits as unlimited', () => {
    expect([isUnlimited(null), isUnlimited(-1), isUnlimited(0), isUnlimited(5)]).toEqual([true, true, false, false]);
  });
});
