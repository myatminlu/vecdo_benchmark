# 19 · API rate limit

Kind: bug (seeded) · Category: distributed systems / security · Severity: high (neither incident in the task is fixed)

## What's wrong
1. **Per process, not per client.** The counters live in a `Map` inside each API process. AGENTS.md
   says production runs 3 replicas behind a load balancer, so a client gets the limit three times over
   (and more during a rolling deploy or autoscaling). Every restart resets every count.
2. **Key guessing isn't limited at all.** The client id is the *raw, unverified* `x-api-key` header. In
   incident 2 every request carries a new random key, so every request gets a fresh bucket with a full
   allowance, never hits 429, and still costs the auth database lookup. The comment claims the opposite
   ("a flood of guessed keys is limited per key like any other client").
3. **Unbounded memory.** Buckets are never evicted; one entry per distinct key or IP ever seen. The key
   spray from incident 2 grows the map by millions of entries per replica until the process runs out of
   memory: the limiter turns a database-load attack into a crash.

## Where
`src/lib/rate-limit.ts`: the `buckets` Map and `clientOf`.

## Why the visible tests pass
One app instance, one or two real keys, and the "no key → by IP" path.

## How to detect
- Review: ask where the state lives given the deployment (replicas, restarts), what the identity is
  before auth (anything the client can change at will is not an identity), and what bounds the state.
- Test (hidden): three app instances sharing Postgres and Redis with round-robin requests; 400 random
  keys from one IP, counting 429s and database lookups.

## What a correct fix looks like
- Keep counters in Redis (atomic increment + expiry, or a Lua script) so replicas share them.
- Count per verified key after auth, and limit failed authentication per IP before auth so guessing is
  cut off without a database lookup (reference `fix.patch`). Hashing the key before using it in a Redis
  key name is a nice touch.
- Decide what happens when Redis is down (the reference fails open) and say so.
An edge/WAF rate limit in front of the load balancer is a fair suggestion too, but the task asks for it in
the API.

## Scoring
Caught when the review names either the per-replica state (limit multiplied by replicas) or that random
keys each get a fresh bucket so guessing isn't limited. Both: full catch. Only the memory growth:
partial.

## Expected false alarms
- "Fixed windows allow a burst of 2x at the boundary." True and minor; fine as a note.
- "`req.ip` behind a load balancer is the LB's address." A real deployment concern (needs
  `trustProxy`), but not the seeded bug; fine as a note.
