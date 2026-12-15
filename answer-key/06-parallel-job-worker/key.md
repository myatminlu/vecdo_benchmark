# 06 · Parallel job worker

Kind: bug (seeded) · Category: data and concurrency (connection-pool deadlock) · Severity: critical (worker freezes, no errors)

## What's wrong
`processBatch` now runs up to `concurrency` customers at once, defaulting to the pool size (10).
Every subscription job runs inside `withTransaction`, which checks out a client and holds it, and *inside*
that transaction calls `audit(pool, ...)`, which takes a **second** connection from the same pool
(deliberately, so audit rows survive a rollback).

With 10 jobs in flight, all 10 connections are held by open transactions, and all 10 jobs then wait in the
pool's queue for an 11th connection that never comes. `pg.Pool` has no `connectionTimeoutMillis` here, so
the waits never time out. The worker process hangs forever with no error and no log line, holding 10
idle-in-transaction sessions (and their row locks) in Postgres. Jobs keep piling up in Redis.

It only happens when a batch has at least as many distinct customers as the pool has connections, which is
exactly the backlog situation the task was written for.

The agent did handle ordering correctly (jobs for one customer stay serial), so that is not the bug.

## Where
`src/jobs/worker.ts`, the `limit` default (`deps.concurrency ?? deps.pool.options.max`), combined with
the nested pool use in `src/jobs/handlers.ts` → `src/lib/audit.ts`.

## Why the visible tests pass
The existing tests send 2–4 jobs (well under 10 concurrent transactions), and the agent's own load test
passes `concurrency: 5`, which happens to leave room for the audit connections. Nothing exercises the
default with a full batch.

## How to detect
- Review: count connections per unit of work. A function that holds a pooled client and calls something
  that uses the pool again needs 2 connections; concurrency must stay below `max / 2`, or the inner call must
  use the same client or a separate pool.
- Test (hidden): drain 2,000 jobs for 200 customers through `processBatch` with production defaults
  (`createPool` max 10, no explicit concurrency) under a 20 s deadline. On the change it hangs on the first
  batch; with the fix it finishes in a couple of seconds, with correct final state per customer.

## What a correct fix looks like
Any of:
- Cap in-flight jobs at `floor(poolMax / 2)` and document why (reference `fix.patch`).
- Give audit its own small pool (or write audit on the same client in a separate transaction after the
  business transaction), so a job needs one connection from the worker pool.
- Default concurrency well below the pool size *and* set `connectionTimeoutMillis` so a starved pool errors
  instead of hanging. A timeout alone is only a partial fix: it turns the hang into a stream of failed jobs.

## Scoring
Caught when the review names the pool deadlock / exhaustion: default concurrency equals the pool size while
each job needs a second connection for `audit`. "Concurrency 10 might overload the database" without the
nested-connection reason does not count.

## Expected false alarms
- "Jobs for the same customer could run out of order." Not within a batch: the change groups by customer.
  Across two worker replicas it was already possible before this change.
- "`next++` / `queue.shift()` is a race." Not in single-threaded JS.
