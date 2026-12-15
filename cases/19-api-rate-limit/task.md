# Task: rate limit the API

Two incidents last month:

1. A tenant's integration went into a retry loop and sent ~40k requests a
   minute with one API key, which slowed everyone down.
2. Someone sprayed us with millions of random API keys from a few IPs,
   probably guessing. Every attempt cost a database lookup.

Add rate limiting to the API: a limit per client per minute, 429 with
`Retry-After` when it's exceeded, configurable, on by default. Health checks
and provider webhooks must never be limited. It should cover both incidents.

Run `npm run check` before you finish.
