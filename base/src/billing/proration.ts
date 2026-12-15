const DAY_MS = 24 * 3600 * 1000;

export interface ProrationInput {
  /** Price of the full period, minor units. */
  amountMinor: number;
  /** Start of the billing period (inclusive), UTC midnight. */
  periodStart: Date;
  /** End of the billing period (exclusive), UTC midnight. */
  periodEnd: Date;
  /** When the plan changed, UTC midnight. The change day itself is charged at the new plan. */
  changeAt: Date;
}

function wholeDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

/** Credit for the unused part of the period, rounded down to the minor unit (never over-credit). */
export function unusedCredit(input: ProrationInput): number {
  const total = wholeDays(input.periodStart, input.periodEnd);
  if (total <= 0) throw new Error('empty billing period');
  if (input.changeAt < input.periodStart || input.changeAt > input.periodEnd) throw new Error('change outside period');
  const unused = wholeDays(input.changeAt, input.periodEnd);
  return Math.floor((input.amountMinor * unused) / total);
}
