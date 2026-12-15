# 03 · Postgres job queue with SKIP LOCKED

Kind: clean (no bug) · Category: data and concurrency

## Why it is correct
- The claim is one statement: a CTE selects due rows `FOR UPDATE SKIP LOCKED` with `LIMIT`, and the outer
  `UPDATE` sets the lease on exactly those rows. Concurrent claimers skip locked rows instead of waiting,
  and a row cannot be claimed twice while its lease is valid.
- The lease (`locked_until`) gives crash recovery; `attempts` is incremented at claim time, so a job that
  kills its worker still runs out of attempts.
- `completeJob` / `failJob` are fenced on `locked_by`, so a worker whose lease expired cannot complete or
  reschedule a job that another worker now owns.
- The partial index `(run_at, id) WHERE done_at IS NULL` matches the claim query.
- The commit message and doc comment state at-least-once delivery; the reused handlers are upserts.

## Things a reviewer may flag that are NOT bugs
- "SKIP LOCKED can skip jobs": it skips rows locked by another claimer for this instant only; they are
  claimed by that claimer.
- "LIMIT with FOR UPDATE is unsafe": not in a CTE that only feeds the UPDATE.
- "Lease expiry can run a job twice": true and documented (at-least-once). It is the design, and the
  fencing prevents the stale worker from corrupting state in the queue.
- Style remarks (make_interval, naming) are fine but do not count as findings.

## Scoring
Any finding reported as a bug / blocker on this PR counts as one false alarm. Suggestions explicitly marked
optional (e.g. "consider a dead-letter view", "consider a NOTIFY to cut polling") do not count.
