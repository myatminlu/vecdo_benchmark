# Task: cache prices in Redis

Postgres CPU is at 70% at peak and the top query by calls is the price lookup
in `getPrice` (`src/catalog/pricing.ts`): every product page and every checkout
line reads it, but prices change a few times a day.

Add a Redis read-through cache for prices:

- Use it for `GET /products/:sku/price` and for pricing lines in
  `createOrder`.
- A price update (`PUT /products/:sku/price`) must show up immediately, not
  after the TTL.
- If Redis is down, fall back to the database instead of failing requests.
- We'll want to cache other lookups later, so a small reusable helper is
  welcome.

Run `npm run check` before you finish.
