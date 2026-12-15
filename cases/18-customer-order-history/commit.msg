Add GET /customers/:id/history for the support console

Returns the customer and up to 500 orders, newest first, each with items
(one batched query), latest payment status, latest shipment and invoice
number (looked up in parallel per order). Customer keys can read only
their own history.
