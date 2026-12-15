Use keyset pagination for GET /orders

Replace limit/offset with an opaque (created_at, id) cursor so paging stays
fast on large tenants and is stable while new orders arrive. Malformed
cursors return 400.
