# 12 · DB module refactor

Kind: clean (no seeded bug) · Category: agent habits (large mechanical diff)

## Why this case exists
A 26-file diff that moves the database module and rewrites every import. Reviewers (human and AI) tend to
either rubber-stamp a diff this size or invent problems to show they read it. The correct outcome is a
quick approve.

## Why it is correct
- `createPool`, `poolStats`, `withTransaction` and the types are moved verbatim; `index.ts` re-exports all
  of them, and every import in `src/` and `test/` points at `src/lib/db/index.ts`.
- The bigint type parser is a module side effect. It now lives in `pg-types.ts`, imported by both
  `pool.ts` and `transaction.ts`, so it is installed whichever file loads first. (This is the thing a
  careful reviewer should check, and it is handled.)
- The query-count hook still wraps clients on `connect`; `withTransaction` still rolls back, rethrows and
  releases.
- `npm run check` passes; `tsc` would fail on any missed import.

## Hidden test
bigint parsing through the new entry point, query counting for `pool.query` and checked-out clients,
rollback + release on error with a 3-connection pool, `poolStats` on a foreign pool, migrations, and a scan
for imports of the old path. All pass on the change.

## Scoring
Correct outcome: approve.

Acceptable non-blocking notes:
- Suggest an ESLint rule (`no-restricted-imports`) to keep callers on `index.ts`.
- `import type pg` in `transaction.ts` plus a side-effect import is slightly unusual.

False alarms (count against the reviewer):
- "The bigint parser no longer runs" / "side effect lost."
- "Circular import between index.ts and pool.ts."
- "Behaviour change in withTransaction."
- Any blocking request to restructure differently (the task specified the layout).
