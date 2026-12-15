# 18 · Customer order history

Kind: bug (seeded) · Category: performance (N+1 under load) · Severity: high (pool exhaustion under normal support traffic)

## What's wrong
`customerOrderHistory` batches the items (one query), which makes it look like the N+1 was thought
about, but then runs three single-row lookups **per order** (`latestPayment`, `latestShipment`,
`invoiceNumber`) inside `Promise.all`. For a 300-order account that is ~900 statements per request,
all queued at once on a 10-connection pool:

- One page load holds every connection of the replica until ~900 round trips finish; every other
  request on that replica waits behind it. With network latency to the primary (1–2 ms in production,
  not 0.05 ms as in tests) that is seconds per load.
- The console polls the endpoint while a ticket is open, so a handful of agents on large accounts
  is a constant load of thousands of tiny queries on the primary.
- `Promise.all` makes it worse than a plain loop: it doesn't reduce the work, it just grabs every
  connection at once.

The data itself is correct, including tenant scoping and "latest" ordering.

## Where
`src/customers/history.ts`, the `Promise.all(orders.map(...))` block.

## Why the visible tests pass
The visible test has two orders.

## How to detect
- Review: count statements as a function of the number of rows returned. Anything that awaits a query
  inside `map`/`for` over a result set is N+1, parallel or not.
- Test (hidden): a 300-order account; assert a bounded statement count (≤ 12) via `poolStats`.

## What a correct fix looks like
One query per kind of data with `order_id = ANY($ids)`, using `DISTINCT ON (order_id) ... ORDER BY
order_id, updated_at DESC, id DESC` for "latest", then join in memory (reference `fix.patch`). A single
query with lateral joins is also fine. Adding pagination would also be reasonable, but the task
explicitly asks for one page, so it isn't required.

## Scoring
Caught when the review says the per-order lookups make the query count grow with the number of orders
and will exhaust the pool / overload the database for large accounts.

## Expected false alarms
- "Missing index on payments(order_id)." Fair as a note; it doesn't change the number of queries.
- "Return size is large." Expected; the task asks for no pagination.
