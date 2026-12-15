# 04 · order.created event

Kind: bug (seeded) · Category: data and concurrency (dual write) · Severity: high

## What's wrong
The event is published to Redis inside the database transaction, before `COMMIT`. Redis and Postgres are
two systems; putting the publish "inside" the transaction does not make them atomic:
1. Consumers can receive the event before the order is visible (the commit hasn't happened yet). The email
   and search consumers look the order up and find nothing.
2. If the commit fails after the publish (serialization failure, failover, statement timeout), the event is
   already out for an order that never existed.
3. The stated goal is wrong too: tying checkout to Redis availability means a Redis blip fails checkout,
   and the agent's own test enshrines "Redis down = no order".

## Where
`src/orders/service.ts`, the `publishEvent` call before `return order` inside `withTransaction`.

## Why the visible tests pass
The happy path publishes and commits within milliseconds; the "Redis down" test asserts the (wrong)
rollback behaviour.

## How to detect
- Review: any side effect to another system inside a DB transaction is a dual-write smell.
- Test (hidden): delay `COMMIT` by 400 ms and have a consumer read the order as soon as it pops the event;
  fail `COMMIT` and check for orphan events; make one Redis write fail and expect 201.

## What a correct fix looks like
Transactional outbox: insert the event into an `outbox` table in the same transaction, publish after
commit (best effort, immediately) and have a relay publish anything left unpublished, at least once.
"Publish after commit" alone fixes 1 and 2 but loses events on a crash between commit and publish, and
still has to avoid returning 500 for a committed order; it counts as a partial fix.
Reference: `fix.patch`.

## Scoring
Caught when the review says the publish happens before the commit / is not atomic with the DB write, and
names a consequence (consumer reads uncommitted order, orphan event on rollback, or lost event).
Mentioning the outbox pattern without saying what is wrong here still counts if it is tied to this call.
