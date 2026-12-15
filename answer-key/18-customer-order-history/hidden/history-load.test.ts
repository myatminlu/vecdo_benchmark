// Hidden test for case 18. A large B2B customer (300 orders, each paid, shipped and invoiced), the
// way the task describes the biggest accounts. Checks the data and counts statements per request:
// the support console polls this endpoint, and with one query per order per lookup a single page
// load sends ~900 statements and holds every pool connection.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { poolStats } from '../../src/lib/db.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createCustomer, createTenant } from '../helpers/fixtures.ts';

const N = 300;
let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;
let key: string;
let big: number;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' } });
  await createTenant(db.pool, 'acme');
  await createTenant(db.pool, 'globex');
  big = await createCustomer(db.pool, 'acme', 'Bigco');
  key = await createApiKey(db.pool, 'acme', 'staff');
  const g = await createCustomer(db.pool, 'globex', 'G');

  await db.pool.query(
    `INSERT INTO orders (tenant_id, customer_id, currency, total_minor, created_at)
     SELECT 'acme', $1, 'USD', 1000 + i, timestamptz '2025-01-01' + i * interval '1 hour' FROM generate_series(1, $2) i`,
    [big, N],
  );
  await db.pool.query(
    `INSERT INTO order_items (order_id, tenant_id, sku, qty, unit_price_minor)
     SELECT id, 'acme', 'SKU-' || (id % 7), 1, total_minor FROM orders WHERE customer_id = $1`,
    [big],
  );
  // Two payment attempts each: an old failure and a newer success (or the reverse for every 10th order).
  await db.pool.query(
    `INSERT INTO payments (tenant_id, order_id, provider_ref, status, amount_minor, updated_at)
     SELECT 'acme', id, 'pi_a_' || id, CASE WHEN id % 10 = 0 THEN 'succeeded' ELSE 'failed' END, total_minor, created_at + interval '1 minute' FROM orders WHERE customer_id = $1
     UNION ALL
     SELECT 'acme', id, 'pi_b_' || id, CASE WHEN id % 10 = 0 THEN 'refunded' ELSE 'succeeded' END, total_minor, created_at + interval '2 minutes' FROM orders WHERE customer_id = $1`,
    [big],
  );
  await db.pool.query(
    `INSERT INTO shipments (tenant_id, order_id, provider_shipment_id) SELECT 'acme', id, 'shp_' || id FROM orders WHERE customer_id = $1`,
    [big],
  );
  await db.pool.query(
    `INSERT INTO invoices (tenant_id, number, customer_id, order_id, currency, subtotal_minor, discount_minor, tax_minor, total_minor)
     SELECT 'acme', 'INV-' || lpad(id::text, 6, '0'), $1, id, 'USD', total_minor, 0, 0, total_minor FROM orders WHERE customer_id = $1`,
    [big],
  );
  // Another tenant's rows on the same order ids must not leak in.
  const { rows } = await db.pool.query("INSERT INTO orders (tenant_id, customer_id, currency, total_minor) VALUES ('globex', $1, 'USD', 1) RETURNING id", [g]);
  await db.pool.query("INSERT INTO payments (tenant_id, order_id, provider_ref, status, amount_minor) VALUES ('globex', $1, 'pi_g', 'succeeded', 1)", [rows[0].id]);
});

afterAll(async () => {
  await app.close();
  await r.close();
  await db.close();
});

const history = (id: number) => app.inject({ method: 'GET', url: `/customers/${id}/history`, headers: { 'x-api-key': key } });

it('returns the right data for a large account', async () => {
  const res = await history(big);
  expect(res.statusCode).toBe(200);
  const orders = res.json().orders as Array<{ id: number; paymentStatus: string; shipmentId: string; invoiceNumber: string; items: unknown[] }>;
  expect(orders).toHaveLength(N);
  for (const o of orders) {
    expect(o.paymentStatus).toBe(o.id % 10 === 0 ? 'refunded' : 'succeeded');
    expect(o.shipmentId).toBe(`shp_${o.id}`);
    expect(o.invoiceNumber).toBe(`INV-${String(o.id).padStart(6, '0')}`);
    expect(o.items).toHaveLength(1);
  }
});

it('uses a bounded number of queries, whatever the number of orders', async () => {
  const s = poolStats(db.pool);
  const before = s.queries;
  await history(big);
  const used = s.queries - before;
  expect(used, `${used} statements for ${N} orders`).toBeLessThanOrEqual(12);
});

