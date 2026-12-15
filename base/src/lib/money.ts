/** Formats minor units for display, e.g. 123456 USD -> "1,234.56". JPY and other 0-decimal currencies supported. */
const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'MMK']);

export function decimalsFor(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
}

export function formatMinor(amountMinor: number, currency: string): string {
  const d = decimalsFor(currency);
  const value = amountMinor / 10 ** d;
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(value);
}

/** Applies basis points (1/100 of a percent) to an amount, rounding half away from zero. */
export function applyBasisPoints(amountMinor: number, bp: number): number {
  const raw = (amountMinor * bp) / 10_000;
  return Math.sign(raw) * Math.round(Math.abs(raw));
}
