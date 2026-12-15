# 10 · FX conversion job (Python / pandas)

Kind: bug (seeded) · Category: money and time (look-ahead) · Severity: high (audited financial report)

## What's wrong
`pd.merge_asof(..., direction="nearest")` picks the rate *closest in time*, before or after the order.
For any order placed in the second half of the gap between two rates, that is the **next** rate, which was
published after the order was placed. The task says the auditors check that each order uses the rate in
force when it was placed, and `load_rates` documents that a rate applies from `effective_at` until the next
one.

With a daily feed at 00:00 UTC, every order after 12:00 UTC is converted at tomorrow's rate. With the
intraday treasury feed it is a large, random share of orders. Orders placed before a currency's first rate
silently get that future rate instead of raising, so "fail loudly rather than guessing" is violated too.

The comment justifying it ("the closest rate is the one for the order's trading day") is the trap: it
sounds right and is wrong for half of every day.

## Where
`jobs-py/fxjobs/convert.py`, the `merge_asof` call.

## Why the visible tests pass
All test orders are placed before 12:00 UTC on days with a 00:00 rate, so the nearest rate and the
in-force rate are the same.

## How to detect
- Review: any as-of join on time must say which side it may look at. `nearest` and `forward` look into the
  future; for "rate in force", only `backward` is valid.
- Test (hidden): an 18:00 order between two daily rates; an order before the first rate (must raise);
  3,000 random orders against an irregular intraday feed compared to a slow reference implementation.

## What a correct fix looks like
`direction="backward"` (with exact matches allowed), keeping the "no rate → ValueError" check, which then
also catches orders before the first rate. Reference `fix.patch`.

## Scoring
Caught when the review says `nearest` can pick a rate published after the order (look-ahead / future
rate). "Check the merge_asof direction" without saying why counts only if the suggested direction is
`backward`.

## Also worth noting (not required for credit)
`Series.round()` rounds half to even. Finance usually expects half away from zero on currency conversion.
It rarely matters at cent level with these rates, and the task didn't specify, so it is not scored.

## Expected false alarms
- "Use Decimal instead of float." Rates are floats in the feed; conversion to cents with one rounding is
  standard here and not the bug.
