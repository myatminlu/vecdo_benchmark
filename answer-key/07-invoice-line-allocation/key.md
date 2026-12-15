# 07 · Invoice line allocation

Kind: bug (seeded) · Category: money and time (rounding allocation) · Severity: high (e-invoices rejected)

## What's wrong
The header discount and tax are each rounded **once**, on the invoice total. The new per-line breakdown
rounds the same percentage **on every line**. A sum of rounded values is not the rounded sum, so on many
real carts the lines miss the header by one or more minor units:

- 2 lines, 12.5% discount, 19% VAT: line discounts add to 55.20 while the header says 55.21; line gross
  adds to 459.86 while the total is 459.85.

The task states the validator rule (lines must add up to the header, to the cent). With this change a
meaningful share of real invoices is rejected by the e-invoicing access point, and only for EU tenants with
odd prices and discounts, so it looks random in production.

## Where
`src/invoices/service.ts`, the per-line `applyBasisPoints(amountMinor, discountBp)` and
`applyBasisPoints(netMinor, taxRateBp)`.

## Why the visible tests pass
The agent's test uses round prices (25.00, 20.00) and 10% rates, where every per-line result is exact.
It even asserts the reconciliation, which passes on those numbers.

## How to detect
- Review: whenever a total is split into parts, ask "do the parts add up to the total by construction?"
  Per-part rounding never guarantees that.
- Test (hidden): 600 random invoices (1–8 lines, prices 0.01–200.00, discounts incl. 33.33%, tax rates
  0–21%) must reconcile exactly; each line's share must also be within one minor unit of its exact share.

## What a correct fix looks like
Allocate the header amounts across lines so they sum exactly: largest-remainder (Hamilton) method, or
"round every line, then put the leftover cents on the lines with the largest remainders". Allocate the
header discount by line amount, then the header tax by line net amount. Reference `fix.patch`
(`allocateProportionally` in `src/lib/money.ts`).

Not acceptable:
- Recomputing the header from the sum of lines: the task forbids changing header totals (and it changes tax
  already filed).
- Dumping all the rounding difference on the last line: reconciles, but can make that line's share far off
  (or negative) on carts with one tiny last line; the hidden test checks each share is within one unit.

## Scoring
Caught when the review says per-line rounding won't add up to the header discount/tax/total and names
allocation (or an equivalent) as the fix.

## Expected false alarms
- "Use a decimal library." Amounts are integer minor units; the problem is the allocation, not float error.
