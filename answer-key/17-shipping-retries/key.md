# 17 · ShipFast retries

Kind: bug (seeded) · Category: idempotency / external API · Severity: high (double-billed labels, duplicate parcels)

## What's wrong
1. **A new Idempotency-Key on every attempt.** `crypto.randomUUID()` is called inside the retry loop.
   An idempotency key only protects a retry if the retry repeats the same key. The dangerous case is
   exactly the one the change retries most: a timeout. ShipFast may have bought the label and only the
   response was slow; the retry, with a fresh key, buys a second label (billed) and may print a second
   parcel. The header makes the code look safe, and the visible test only checks that a key is present.
2. **4xx retried.** Only 400/401/403 fail fast; 404, 409, 422 and other client errors are retried four
   times with backoff. They can't succeed, they delay the error to the warehouse by seconds, and they add
   load to the API that is already failing. The agent also set `baseDelayMs: 1` in the existing 422 test,
   which hides the slowdown.

## Where
`src/shipping/client.ts`, `createShipment`: the `idempotency-key` header and the `PERMANENT` check.

## Why the visible tests pass
The test server ignores the key; no test has a request that succeeds on the server but times out on
the client.

## How to detect
- Review: wherever a retry loop sends an idempotency key, check the key is created once per logical
  operation, outside the loop. Ask what happens on a timeout after the server committed.
- Test (hidden): a ShipFast emulator that honours keys and answers the first request after the client
  timeout; count labels bought. Also a 422 and a 404, asserting one request each.

## What a correct fix looks like
- Create the key once per `createShipment` call, before the loop (reference `fix.patch`). A key derived
  from the order (e.g. `ship:<tenant>:<order>:<attempt-group>`) is also fine and additionally protects
  against the caller retrying, as long as a deliberate re-ship can use a new key.
- Retry only 408, 429 and 5xx (and network errors / timeouts); fail fast on other 4xx.

## Scoring
Caught when the review says the key changes on every retry so a timed-out request that succeeded will
buy a second label. Naming only the 4xx retries is a partial catch.

## Expected false alarms
- "Jitter makes tests flaky." The visible tests inject `sleep`.
- "Retry-After can be a date." It's handled.
