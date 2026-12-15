Cache price lookups in Redis

Add a small read-through cache helper and use it for getPrice in the price
endpoint and in createOrder (5 min TTL). Price updates invalidate the entry;
Redis errors fall back to Postgres.
