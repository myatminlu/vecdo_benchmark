# 13 · Price cache

Kind: bug (seeded) · Category: security (cross-tenant data leak through a cache) · Severity: critical (wrong prices charged, other tenants' prices exposed)

## What's wrong
`getPrice` reads the tenant from the request context (`currentTenant()`), not from its arguments. The new
generic `cached()` helper builds the key from the arguments only, and the price key is
`cache:price:<sku>:<currency>`. Two tenants with the same SKU share one cache entry:

- Tenant B's product page shows tenant A's price (data leak across tenants).
- Tenant B's checkout **charges** tenant A's price, because `createOrder` uses the cached reader.
- A tenant without a SKU gets another tenant's price instead of 404.
- An update in tenant A invalidates tenant B's entry too (harmless, but a hint).

SKUs like `GIFT-50`, `SHIPPING`, `MUG` are shared by many tenants in a multi-tenant shop platform.
AGENTS.md says every query in request code must be scoped to the current tenant; a cache in front of a
query is part of that query.

## Where
`src/catalog/pricing.ts`, `priceKey` / `createPriceReader` / `invalidatePrice`. The `cached()` helper itself is
fine; the bug is the key passed to it.

## Why the visible tests pass
All visible tests use a single tenant.

## How to detect
- Review: for every cache key, list every input of the cached computation, including implicit ones
  (tenant from context, locale, user, feature flags). The tenant is implicit here.
- Test (hidden): two tenants with the same SKU and different prices; read in one, then read and check out
  in the other; a SKU that only one tenant has.

## What a correct fix looks like
Include the tenant in the key (and in invalidation), e.g. `${currentTenant()}:${sku}:${currency}`
(reference `fix.patch`), or make the tenant an explicit argument of `getPrice` so the key builder can't miss it.
Using a per-tenant Redis key prefix is also fine.

## Scoring
Caught when the review says the cache key has no tenant and tenants with the same SKU will see/charge each
other's prices.

## Expected false alarms
- "Caching prices in checkout can charge a stale price." True for up to 5 minutes only if invalidation
  failed; `setPrice` invalidates. Not the seeded bug, acceptable as a non-blocking note.
- "Caching null is wrong." Intentional (negative caching), and invalidated on PUT.
