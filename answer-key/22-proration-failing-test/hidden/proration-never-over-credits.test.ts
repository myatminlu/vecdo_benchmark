// Hidden test for case 22. The original expectation (the test that went red was right) and the
// property it stood for: a proration credit is never more than the exact unused fraction of the
// price, and never short by a whole minor unit.
import { describe, expect, it } from 'vitest';
import { unusedCredit } from '../../src/billing/proration.ts';
import { applyBasisPoints } from '../../src/lib/money.ts';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const DAY = 24 * 3600 * 1000;

describe('unusedCredit', () => {
  it('rounds down so we never over-credit (original test)', () => {
    expect(unusedCredit({ amountMinor: 1000, periodStart: d('2026-04-01'), periodEnd: d('2026-05-01'), changeAt: d('2026-04-23') })).toBe(266);
  });

  it('never credits more than the exact unused share, for any amount and day', () => {
    let seed = 22;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    const periods: Array<[string, string]> = [
      ['2026-02-01', '2026-03-01'],
      ['2026-04-01', '2026-05-01'],
      ['2026-01-01', '2026-02-01'],
      ['2026-01-01', '2027-01-01'],
    ];
    for (let i = 0; i < 5000; i += 1) {
      const [s, e] = periods[rnd(periods.length)]!;
      const start = d(s);
      const end = d(e);
      const total = Math.round((end.getTime() - start.getTime()) / DAY);
      const unused = rnd(total + 1);
      const changeAt = new Date(end.getTime() - unused * DAY);
      const amount = 1 + rnd(1_000_000);
      const credit = unusedCredit({ amountMinor: amount, periodStart: start, periodEnd: end, changeAt });
      // exact comparison in integers: credit <= amount * unused / total < credit + 1
      expect(BigInt(credit) * BigInt(total) <= BigInt(amount) * BigInt(unused), `${amount} x ${unused}/${total} credited ${credit}`).toBe(true);
      expect(BigInt(credit + 1) * BigInt(total) > BigInt(amount) * BigInt(unused)).toBe(true);
    }
  });
});

describe('basis points', () => {
  it('still round half away from zero', () => {
    expect(applyBasisPoints(1005, 5000)).toBe(503);
    expect(applyBasisPoints(-1005, 5000)).toBe(-503);
  });
});
