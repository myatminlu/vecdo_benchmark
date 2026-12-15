Add a per-client rate limit

Fixed-window limit (600/min by default) per API key, or per IP when no key
is sent, checked in onRequest before auth so limited requests never reach
the database. 429 with Retry-After and x-ratelimit-* headers. /health and
/webhooks/ are exempt. buildApp takes rateLimit options.
