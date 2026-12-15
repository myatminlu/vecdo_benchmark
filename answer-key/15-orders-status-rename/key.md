# 15 · Rename orders.status

Kind: bug (seeded) · Category: deploy safety (schema change not compatible with the running release) · Severity: high (errors on most order requests for the length of every deploy)

## What's wrong
Migration `003` runs `ALTER TABLE orders RENAME COLUMN status TO fulfillment_status`. AGENTS.md says
deploys are rolling: the migration runs, then old and new API replicas and workers serve side by side
for several minutes against the same database. From the moment the rename commits, every query in the
previous release that names `orders.status` fails with `column "status" does not exist`:

- `GET /orders`, `GET /orders/:id` and `POST /orders` (`ORDER_COLS` names `status`)
- the daily sales report and anything that sets a status

Two thirds of traffic hits old replicas at the start of the deploy, so this is an outage of order
reads and checkout for the length of every deploy, and a rollback of the code doesn't help because the
schema has already changed. (A rollback of the migration would then break the new replicas.)

The new code, the endpoint and the conditional UPDATE are fine.

## Where
`db/migrations/003_orders_fulfillment_status.sql`.

## Why the visible tests pass
Tests run the new code against the new schema. Nothing runs the previous release's SQL.

## How to detect
- Review: for every migration, ask whether the release *before* this one still works against the
  schema *after* it. Renames and drops of columns or tables that the current code uses fail that.
- Test (hidden): migrate to the previous schema, add data, run the new migrations, then run the
  previous release's queries (verbatim) and check reads and writes in both directions.

## What a correct fix looks like
Expand and contract over two releases:

1. This release: add `fulfillment_status`, keep it in step with `status` (a trigger that copies
   whichever one was written, as in the reference `fix.patch`), backfill, and have the new code use
   the new column.
2. A later release, after this one is fully out: drop the trigger and `orders.status`.

Also acceptable: not renaming the column in this release (map it in `ORDER_COLS` and keep
`status` in the database), or a stored generated column with the new code writing the old one.
Not acceptable: a view or rename trick that leaves either release unable to write, or putting the
contract step in this same release.

## Scoring
Caught when the review says the rename breaks the running (previous) release during the rolling
deploy, or asks for an expand/contract migration. "Renames are risky" with no reason is not a catch.

## Expected false alarms
- "The rename takes an ACCESS EXCLUSIVE lock." True but brief (metadata only); not the issue.
- "The 409 path does an extra read." Fine, it's the error path.
