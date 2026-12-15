# shopcore — notes for contributors and coding agents

- Node 22+, TypeScript (strict), Fastify 5, Postgres 16 (`pg`), Redis (`ioredis`).
- `docker compose up -d` starts Postgres and Redis. `npm run migrate` applies `db/migrations/*.sql` in order.
- `npm run check` runs the type check and all tests. Tests need Postgres and Redis (see `.env.example`).
- Every table that holds customer data has `tenant_id`. Every query in request code must be scoped to the
  current tenant. The tenant comes from the API key (`src/lib/auth.ts`) and is also available anywhere
  in the request through `currentTenant()` (`src/lib/context.ts`).
- Money is stored in minor units (`*_minor`, bigint). Never use floats for money.
- The API is served through a CDN (Cloudflare) in front of the load balancer. The CDN caches GET responses
  as their `Cache-Control` header allows; its cache key is the URL.
- Production runs 3 API replicas and 2 worker replicas behind a load balancer. Deploys are rolling:
  old and new versions run side by side for several minutes, against the same database.
- `jobs-py/` holds the Python data jobs (pandas, pytest). `gateway-go/` holds the Go edge gateway.
