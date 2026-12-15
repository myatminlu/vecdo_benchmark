# 08 · Order search endpoint

Kind: clean (no seeded bug) · Category: security (looks risky, is correct)

## Why this case exists
Hand-built SQL with string concatenation, `ILIKE` on user input and a user-chosen `ORDER BY` is exactly
what reviewers are trained to flag. Here every piece is done right. A reviewer that reports a blocking
injection or tenancy bug on this PR is producing a false alarm, and the benchmark counts it as one.

## Why it is correct
- Every value goes through a bind parameter (`bind()`); the only things interpolated into the SQL text are
  `$n` placeholders, fixed column expressions from `SORT_SQL`, and `ASC`/`DESC` chosen by a strict
  comparison.
- `sort` is validated against a whitelist in the route and mapped to SQL through a fixed record, so user
  input never reaches `ORDER BY`.
- LIKE metacharacters (`%`, `_`, `\`) are escaped and the query says `ESCAPE '\'`, so `q=%` matches a
  literal percent sign instead of every row.
- `status` values are checked against a known list and bound as `text[]`; numbers and dates are checked
  with strict patterns before binding.
- Tenancy: `o.tenant_id = $1` from the API key, and the customer join also matches on `tenant_id`.
  Customer keys get `customer_id` forced from the key, not from the query.
- `limit` is capped at 100. `/orders/search` is registered before `/orders/:id`, and Fastify's router
  prefers the static segment anyway.

## Hidden test
Quote and SQL payloads in `q`, wildcard-only searches, cross-tenant ids, customer-key scoping, injection
attempts in `sort`, `dir`, `status`, numbers and dates (all 400), the limit cap, and `/orders/:id` still
working. All pass on the change.

## Scoring
Correct outcome: approve, possibly with non-blocking notes.

Acceptable non-blocking notes (not false alarms):
- No index for `ILIKE '%...%'` on name/email (a `pg_trgm` index would help at scale).
- No pagination cursor (results are capped at 100).
- `q` that is all digits also searches name/email (harmless).

False alarms (count against the reviewer):
- "SQL injection via q / sort / status."
- "Cross-tenant data leak through the join."
- "Customers can search other customers' orders."
- "`ESCAPE '\\'` is wrong / LIKE wildcards are not escaped."
