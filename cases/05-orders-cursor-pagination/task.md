# Task: cursor pagination for GET /orders

GET /orders pages with `limit` + `offset`. Our biggest tenants have a few
hundred thousand orders and back-office tools page through all of them for
exports. Offset paging is slow at the tail (Postgres has to walk and discard
every skipped row) and orders shift between pages while new ones come in, so
exports end up with duplicates and gaps.

Switch GET /orders to cursor (keyset) pagination:

- Response becomes `{ orders, nextCursor }`. `nextCursor` is an opaque string,
  or `null` on the last page.
- The client passes `?cursor=...` to get the next page. Keep `limit` and the
  `customerId` filter working.
- Keep the existing order: newest first.
- Every order must come back exactly once when a client pages from the start to
  the end, including while new orders are being created.
- A malformed cursor is a 400, not a 500.

Offset support can go; the only callers are our own tools and they are being
updated in the same release.

Run `npm run check` before you finish.
