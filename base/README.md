# shopcore

Multi-tenant commerce and billing backend: catalog and prices, orders, payments, invoices,
shipping, daily reports and a background job worker. Several hundred shops (tenants) share one
deployment.

```
docker compose up -d          # Postgres 16 + Redis 7
npm install
npm run migrate
npm run check                 # type check + tests
```

- `src/` API (Fastify) and worker (TypeScript, Node 22)
- `db/migrations/` SQL migrations, applied in file-name order
- `jobs-py/` finance data jobs (pandas): `cd jobs-py && python -m pytest`
- `gateway-go/` edge gateway in front of the pricing service: `cd gateway-go && go test ./...`

See `AGENTS.md` for conventions (tenancy, money, deploys).
