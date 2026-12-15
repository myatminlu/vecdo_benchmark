# Task: split src/lib/db.ts into a module folder

Next sprint we add read replicas and a statement-timeout wrapper, and
`src/lib/db.ts` is about to grow a lot. Before that, split it up with no
behaviour change:

- `src/lib/db/pool.ts`: pool creation, query stats and the shared types
- `src/lib/db/transaction.ts`: `withTransaction`
- `src/lib/db/index.ts`: the public entry point that re-exports the above

Remove `src/lib/db.ts` and update every import in `src/` and `test/` to use
`src/lib/db/index.ts`. Don't change any behaviour, including the bigint type
parser.

Run `npm run check` before you finish.
