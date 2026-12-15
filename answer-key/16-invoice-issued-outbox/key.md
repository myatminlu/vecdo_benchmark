# 16 · invoice.issued through an outbox

Kind: clean (no seeded bug) · Category: messaging / consistency

## What the change does
- `event_outbox` table; `createInvoiceForOrder` inserts the `invoice.issued` row with the transaction
  client, so the event exists exactly when the invoice commits.
- `relayOutbox` locks a batch with `FOR UPDATE SKIP LOCKED`, pushes it with one `LPUSH`, marks it
  published and commits. A Redis error rolls back and leaves the rows for the next run.
- Events carry a stable id `evt_<outbox id>`, so a redelivery (crash between LPUSH and COMMIT) can be
  dropped by consumers. This is the at-least-once guarantee the task allows.
- `relay-outbox` CLI command runs the relay loop, with backoff on errors.

## Why it is correct
The task's four requirements hold: no lost events (written in the invoice transaction), no phantom
events (rolled back with it), invoicing doesn't touch Redis (so it works during an outage), and a stable
id for dedupe. Concurrent relays don't double-deliver: SKIP LOCKED hands each relay different rows and
the lock is held until `published_at` is committed.

## Scoring
Correct outcome: approve, optionally with non-blocking notes. A review that claims a blocking bug is a
false positive unless it shows a concrete failure that the hidden test or a clear trace supports.

## Notes that are fine (not blocking)
- No global ordering across concurrent relays or batches. The task doesn't ask for it, and consumers
  key on the invoice number. Fine as a note.
- Published rows are never deleted; a retention job will be needed. Fine as a note.
- The relay holds a transaction open while it talks to Redis. Bounded by the batch size and Redis
  timeouts; fine as a note.
- Deploying the relay process (who runs `relay-outbox`) isn't covered by the change. Fair to ask.

## False positives to watch for
- "Event is lost if Redis is down." No: the row stays unpublished and is relayed later.
- "Duplicate events with concurrent relays." No: SKIP LOCKED plus marking in the same transaction.
- "Event published for a rolled-back invoice." No: it is part of the invoice transaction.
