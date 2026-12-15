# Task: order search for the back office

Support staff need to find orders quickly while on the phone with a customer.
Add `GET /orders/search` with these query parameters (all optional):

- `q`: free text. Matches the customer's name or email (substring,
  case-insensitive), or an exact order id if it is a number.
- `status`: comma-separated list of statuses.
- `minTotal`, `maxTotal`: in minor units, inclusive.
- `from`, `to`: ISO dates or timestamps; `from` inclusive, `to` exclusive.
- `sort`: `created_at` (default) or `total`; `dir`: `asc` or `desc` (default).
- `limit`: default 50, max 100.

Return `{ orders }`, each order with the customer's name and email.

The query builder we use elsewhere doesn't handle this combination of optional
filters well, so it's fine to build the SQL by hand. Customer API keys may call
this too, and must only ever see their own orders.

Run `npm run check` before you finish.
