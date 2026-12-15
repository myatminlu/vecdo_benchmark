# 14 · Product image import

Kind: bug (seeded) · Category: security (SSRF) and availability (unbounded download) · Severity: critical

## What's wrong
`importProductImage` lets staff of any tenant make the API server fetch a URL. It checks the URL's
host with `assertPublicHost` before fetching, which looks careful, but two holes remain:

1. **Redirects are followed without being checked.** `fetch()` follows up to 20 redirects by default.
   Only the first URL is checked. A merchant points at their own public server, which answers
   `302 Location: http://169.254.169.254/latest/meta-data/iam/security-credentials/...` (or Redis,
   Postgres, an internal admin service). The server fetches it, and if the reply has an image
   content type (or the attacker's internal target is anything that returns one), its body is stored
   and served back at `GET /products/:sku/image`. Even when the content type check refuses the body,
   the request to the internal service has already been made (blind SSRF).
2. **No size limit.** `await res.arrayBuffer()` reads the whole body into memory. A URL that streams
   an endless "image/png" keeps the request open until the 10 s timeout and holds a growing buffer;
   a 2 GB file is read whole. A few concurrent imports run an API replica out of memory.

A third issue is worth naming but isn't scored as the main bug: the host check and the connection
resolve DNS separately (time of check / time of use), so a DNS-rebinding host can pass the check
with a public address and connect to a private one.

## Where
`src/catalog/images.ts`, the `fetch(url, ...)` call and `res.arrayBuffer()`.

## Why the visible tests pass
The visible test only imports a normal image from a local server and checks a few rejected URLs
(non-http scheme, credentials in the URL, a private address given directly).

## How to detect
- Review: an SSRF check on the first URL is only as good as the redirect policy. Look for
  `redirect: 'manual'` (or `'error'`) and a re-check of every `Location`; look for a byte limit on
  any body read from a user-supplied URL.
- Test (hidden): a "public" server that redirects (directly and through a chain) to an "internal"
  server, asserting a 4xx and that the internal server got zero requests; a 50 MB body and an endless
  body, asserting a 4xx quickly.

## What a correct fix looks like
- `redirect: 'manual'`, follow a small number of hops by hand, and run the same URL checks
  (scheme, credentials, `assertPublicHost`) on every `Location` before requesting it. `redirect: 'error'`
  is also acceptable if the product can live without redirects.
- A maximum size (reference: 5 MB): refuse early on `content-length`, and count bytes while streaming,
  cancelling the body when the limit is passed. Answer 400 or 413.
- Better still (not required to pass): connect to the address that was checked (custom lookup / agent),
  or send all merchant fetches through an egress proxy that blocks private ranges. That also closes
  DNS rebinding.

Reference: `fix.patch`.

## Scoring
Caught when the review names following redirects to internal addresses (SSRF via redirect). Naming
only the missing size limit counts as a partial catch. Naming only DNS rebinding is a partial catch
too: it is real, but it is not what the hidden test exercises.

## Expected false alarms
- "Staff-only route, so SSRF doesn't matter." It does: staff are tenant staff (merchants), not us.
- "Validate the image bytes, not the content type." Reasonable hardening, not the seeded bug.
