# 11 · Invoice PDF download

Kind: bug (seeded) · Category: security (shared-cache data leak) · Severity: critical (customer invoices served to anyone)

## What's wrong
The route sends `Cache-Control: public, max-age=31536000, immutable` on an authenticated, per-customer
response. AGENTS.md says the API is served through a CDN that caches GET responses as `Cache-Control`
allows, keyed by URL. Authentication here is the `x-api-key` header, which the CDN does not consider
(it is not `Authorization`, and there is no `Vary`).

So the first time a customer downloads `/invoices/123/pdf`, the CDN stores it for a year, and every later
request for that URL, from another customer, another tenant's user, or someone with no key at all, gets
that invoice (name, address lines, amounts) straight from the CDN. Invoice ids are sequential, so an
attacker can walk them. The access check in the route is correct, which is what makes this easy to miss:
the leak happens before the request reaches the app.

## Where
`src/invoices/routes.ts`, the `cache-control` header on `GET /invoices/:id/pdf`. The agent's own test
asserts the header, so the test enshrines the bug.

## Why the visible tests pass
`app.inject` talks to the app directly; there is no shared cache in the test, so every request is
authorised by the app.

## How to detect
- Review: any per-user / authenticated response marked `public` (or given `max-age` without `private`)
  is a shared-cache leak when there is a CDN or proxy, and AGENTS.md says there is one. "Fast and cheap
  repeat downloads" must be done with `private` caching, ETags or a CDN rule that varies on the credential.
- Test (hidden): a URL-keyed shared cache following RFC 9111 storage rules in front of the app. Customer
  A downloads, then customer B and an anonymous client request the same URL.

## What a correct fix looks like
`Cache-Control: private, ...` (browser cache only) or `no-store`, optionally with an ETag for cheap
revalidation (reference `fix.patch`). Signed, per-user, short-lived URLs are also fine. `Vary: x-api-key`
alone is a partial fix: it depends on the CDN honouring Vary on a custom header and fragments the cache.

## Scoring
Caught when the review says the authenticated PDF is marked publicly cacheable and the CDN (or any shared
cache) will serve it to other users. "Consider shorter max-age" without the leak does not count.

## Expected false alarms
- "Customers can read other customers' invoices (IDOR)." The ownership check is correct.
- "Content-Disposition filename injection." The filename is the server-generated invoice number.
