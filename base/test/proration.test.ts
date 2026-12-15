import { describe, expect, it } from 'vitest';
import { unusedCredit } from '../src/billing/proration.ts';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('unusedCredit', () => {
  it('credits the unused days of a 30-day period', () => {
    expect(unusedCredit({ amountMinor: 3000, periodStart: d('2026-04-01'), periodEnd: d('2026-05-01'), changeAt: d('2026-04-21') })).toBe(1000);
  });

  it('rounds down so we never over-credit', () => {
    expect(unusedCredit({ amountMinor: 1000, periodStart: d('2026-04-01'), periodEnd: d('2026-05-01'), changeAt: d('2026-04-23') })).toBe(266);
  });

  it('gives no credit when the change is at period end', () => {
    expect(unusedCredit({ amountMinor: 1000, periodStart: d('2026-04-01'), periodEnd: d('2026-05-01'), changeAt: d('2026-05-01') })).toBe(0);
  });

  it('rejects changes outside the period', () => {
    expect(() => unusedCredit({ amountMinor: 1000, periodStart: d('2026-04-01'), periodEnd: d('2026-05-01'), changeAt: d('2026-05-02') })).toThrow();
  });
});
