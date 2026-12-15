Split src/lib/db.ts into src/lib/db/

Move pool creation and stats to pool.ts and withTransaction to
transaction.ts behind an index.ts entry point, and update all imports.
No behaviour change.
