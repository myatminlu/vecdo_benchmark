Rename orders.status to fulfillment_status; add status endpoint

Migration 003 renames the column. Code reads and writes fulfillment_status
and the API keeps the `status` field. PATCH /orders/:id/status moves an order
through pending, paid, packed, shipped, delivered or cancelled, with the
allowed moves checked in one conditional UPDATE.
