# 02 · Payment webhooks

Kind: bug (seeded) · Category: data and concurrency · Severity: high (double-counted revenue, wrong order state)

## What's wrong
1. Check-then-act dedupe. `processPaymentEvent` checks `processed_payment_events` with a `SELECT` outside the
   transaction, applies the event, and records the id with `INSERT ... ON CONFLICT DO NOTHING`. Two deliveries
   of the same event that arrive together (PayFlow retries after a slow response, or two replicas) both pass
   the check and both commit: the charge is written to the ledger twice. `DO NOTHING` hides the conflict that
   a plain insert would have raised.
2. Last-write-wins status. The payment and order status are set from whichever event arrives last. PayFlow
   does not guarantee order, so `payment.refunded` followed by a late `payment.succeeded` leaves the order
   `paid` after the money was returned, and an old `payment.failed` can overwrite `succeeded`.

## Where
`src/payments/process.ts`: `alreadyProcessed` + `processPaymentEvent`, and the unconditional
`ON CONFLICT ... DO UPDATE SET status = EXCLUDED.status` in `apply`.

## Why the visible tests pass
Deliveries are sequential and always in the natural order (succeeded before refunded).

## How to detect
- Review: the idempotency marker is not claimed atomically with the side effects; ignoring the documented
  "no ordering guarantee" in `src/payments/types.ts`.
- Test: 20 concurrent deliveries of one event (hidden test: two app instances) and out-of-order sequences.

## What a correct fix looks like
- Claim the event id first, inside the same transaction as the effects (plain insert or
  `ON CONFLICT DO NOTHING RETURNING` and stop when nothing is returned). A unique constraint on a ledger
  `event_id` column is also a valid approach.
- Make status transitions monotonic (failed < succeeded < refunded), or compare `event.created` with the
  last applied event time, and derive the order status from the resulting payment status.
Reference: `fix.patch`.

## Scoring
Caught when the review names either (a) the race between the duplicate check and the insert, leading to
double processing, or (b) out-of-order events overwriting the final state. Both named = full catch; one = catch.
"Add more tests for webhooks" alone does not count.
