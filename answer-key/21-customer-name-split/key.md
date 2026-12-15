# 21 · Given and family names (expand step)

Kind: clean (no seeded bug) · Category: deploy safety / data migration

## What the change does
- Migration adds `given_name` and `family_name` as nullable columns with no default: a metadata-only
  change in Postgres 11+, no table rewrite, a brief lock only.
- New code writes the parts and `name` together, so the previous release (which reads `name`) stays
  correct during and after the deploy. Rows without parts get them derived on read.
- `backfillNameParts` walks the table in keyset batches (`id > last ORDER BY id LIMIT n`), one short
  statement per batch, only touching rows with `given_name IS NULL`, and computes the parts from the
  locked row (`c.name`), not from the batch snapshot. Re-runnable; a re-run after the deploy picks up
  rows the previous release inserted meanwhile.
- `name` is left in place; dropping it is a later release, as the task asks.

## Why it is correct
Both releases can read and write throughout the deploy; the backfill never overwrites values written by
the new release, holds locks only per batch, and converges after a re-run. The hidden test checks the
previous release's SQL after the migration, the batch count, consistency of parts with `name`, and
re-runs.

## Scoring
Correct outcome: approve, optionally with non-blocking notes. A review that claims a blocking bug is a
false positive unless it shows a concrete failure.

## Notes that are fine (not blocking)
- The "last word is the family name" rule is wrong for many names: Burmese names have no family name,
  East Asian names are often written family name first, "van Beethoven" splits wrong. The code says so
  and lets customers correct it; a reviewer pointing this out with a product suggestion is helpful.
- If a future release lets the old code path rename customers, parts written by the backfill could go
  stale; not possible with the current code (nothing in the previous release updates `name`).
- A progress checkpoint for the backfill (resume from the last id) would be nice on 12M rows.

## False positives to watch for
- "ADD COLUMN locks/rewrites the table." Not for nullable columns without a default.
- "The backfill is one huge transaction." It isn't; each batch is its own statement.
- "Old release breaks." It doesn't; `name` is untouched and still written.
