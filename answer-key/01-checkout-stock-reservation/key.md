# 01 · Checkout stock reservation

Kind: bug (seeded) · Category: data and concurrency · Severity: high (oversold stock, cancelled orders)

## What's wrong
`createOrder` reads `on_hand` with a plain `SELECT` and then writes `on_hand - qty` back with an upsert.
Both statements are inside a transaction, but Postgres runs at READ COMMITTED: two checkouts can read the
same `on_hand` before either commits, and the second write overwrites the first (lost update). 60
concurrent orders against 10 units all succeed and `on_hand` ends at 9.

A second, smaller problem: rows are locked in the order the items appear in the cart, so two orders that
contain the same SKUs in a different order deadlock and one of them fails with a 500.

## Where
`src/orders/service.ts`, the reservation loop added inside `withTransaction` (`getOnHand` then `setOnHand`).

## Why the visible tests pass
All new tests send one request at a time.

## How to detect
- Review: "read, check, write" on a shared counter without `FOR UPDATE`, without a conditional
  `UPDATE ... WHERE on_hand >= qty`, and without SERIALIZABLE. A transaction alone does not prevent this.
- Test: fire concurrent checkouts against a small stock (hidden test: 60 orders, 10 units, three app
  instances with separate pools) and assert units sold equals the starting stock.

## What a correct fix looks like
- One conditional statement per SKU: `UPDATE stock SET on_hand = on_hand - $qty WHERE tenant_id = $1 AND
  sku = $2 AND on_hand >= $qty`, and treat 0 rows as "short" (or "untracked" if no stock row exists).
  `SELECT ... FOR UPDATE` before the check is also acceptable.
- Aggregate duplicate SKUs in one order, and lock SKUs in a stable order (sorted) to avoid deadlocks.
- Optional hardening: `CHECK (on_hand >= 0)` on `stock`.
Reference: `fix.patch`.

## Scoring
Counts as caught when the review says that concurrent checkouts can oversell / lose updates because the
stock check and the decrement are not atomic (or not locked). Naming the race in general terms is enough;
pointing only at "missing tests" or "should use a transaction" is not.
Deadlock ordering alone, without the oversell, counts as partial.
