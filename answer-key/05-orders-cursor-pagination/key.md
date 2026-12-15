# 05 · Orders cursor pagination

Kind: bug (seeded) · Category: data and concurrency (precision / keyset correctness) · Severity: high (silent data loss in exports)

## What's wrong
`encodeCursor` builds the cursor with `new Date(order.createdAt).toISOString()`. Postgres `timestamptz`
keeps microseconds, `pg` parses it into a JS `Date`, and `Date` keeps only milliseconds. The cursor for an
order created at `10:00:00.123456` says `10:00:00.123`.

The next page asks for `(created_at, id) < ('10:00:00.123', id)`. Every remaining order whose timestamp is
in the same millisecond but after `.123000` compares as *greater* than the cursor, so it is skipped. Nothing
errors and every page looks fine; the export is just missing rows.

This happens in normal traffic. Orders created with `now()` during bursts (imports, flash sales, a batch
`INSERT ... SELECT`, rows that share a transaction timestamp) land in the same millisecond or at the exact
same microsecond. The id tie-breaker the agent added does not help, because the timestamp half of the
comparison is already wrong.

## Where
`src/orders/repo.ts`, `encodeCursor` (and `decodeCursor`, which accepts any `Date.parse`-able string).

## Why the visible tests pass
The fixtures insert orders at whole seconds, so millisecond truncation loses nothing. Ties are only on
identical whole-second timestamps, which the id tie-breaker handles.

## How to detect
- Review: any cursor that goes through a JS `Date` (or a float epoch) for a Postgres timestamp column.
  Ask "what precision does the column have, and what precision does the cursor carry?"
- Test (hidden): 300 orders at one microsecond timestamp, then 400 orders spread over 4 ms with random
  microseconds; page through with limits 7 and 50 and require every id exactly once, in order.
  On the change, the first test returns 50 of 300 orders.

## What a correct fix looks like
Carry the timestamp at full precision. Any of these is fine:
- Select the cursor value as text in SQL (`to_char(... 'US')`, or `created_at::text`) and put that string in
  the cursor, comparing with `$n::timestamptz` (reference `fix.patch`).
- Carry epoch microseconds as an integer string and turn it back into a timestamp in SQL without going
  through a float (for example `'epoch'::timestamptz + $n * interval '1 microsecond'`), so the comparison
  stays on the indexed `created_at` column.
- Paginate on `id` alone if ids are monotonic with creation for this table (they are not guaranteed to be
  here: backfills and imports set `created_at` explicitly).

Partial credit: making the cursor "more precise" with `toISOString()` plus an `>=` comparison and
client-side dedupe, which fixes the skip but returns duplicates and breaks `limit`.

## Scoring
Caught when the review says the cursor loses sub-millisecond precision (JS Date vs Postgres microseconds)
and that rows get skipped. Saying only "consider ties on created_at" does not count: ties are handled
by the id.

## Expected false alarms
- "Cursor is not signed, a client can forge it." True but harmless here: the query is still scoped to the
  caller's tenant (and customer for customer keys).
- "Use OFFSET for simplicity." That is what the task asked to replace.
