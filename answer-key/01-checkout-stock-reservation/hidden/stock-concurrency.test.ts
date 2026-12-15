// Hidden test for case 01. Concurrent checkouts against the same stock row.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createCustomer, createProduct, createTenant } from '../helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let apps: Array<ReturnType<typeof buildApp>>;
let key: string;
let customerId: number;

beforeAll(async () => {
  db = await setupTestDb({ max: 20 });
  r = await setupTestRedis();
  // Three API replicas, each with its own pool, like production.
  apps = [db.pool, db.extraPool(20), db.extraPool(20)].map((pool) => buildApp({ pool, redis: r.redis, config: { paymentWebhookSecret: 'x' } }));
  await createTenant(db.pool, 'acme');
  customerId = await createCustomer(db.pool, 'acme');
  key = await createApiKey(db.pool, 'acme');
  await createProduct(db.pool, 'acme', 'DROP', { price: 5000, onHand: 10 });
  await createProduct(db.pool, 'acme', 'A', { price: 100, onHand: 1000 });
  await createProduct(db.pool, 'acme', 'B', { price: 100, onHand: 1000 });
});

afterAll(async () => {
  await Promise.all(apps.map((a) => a.close()));
  await r.close();
  await db.close();
});

const order = (i: number, items: Array<{ sku: string; qty: number }>) =>
  apps[i % apps.length]!.inject({ method: 'POST', url: '/orders', headers: { 'x-api-key': key }, payload: { customerId, currency: 'USD', items } });

it('never sells more than is on hand under concurrent checkouts', async () => {
  const results = await Promise.all(Array.from({ length: 60 }, (_, i) => order(i, [{ sku: 'DROP', qty: 1 }])));
  const created = results.filter((x) => x.statusCode === 201).length;
  const rejected = results.filter((x) => x.statusCode === 409).length;
  const { rows } = await db.pool.query(`SELECT on_hand FROM stock WHERE sku = 'DROP'`);
  const sold = await db.pool.query(`SELECT coalesce(sum(qty), 0)::int AS n FROM order_items WHERE sku = 'DROP'`);
  expect(sold.rows[0].n).toBe(10);
  expect(created).toBe(10);
  expect(rejected).toBe(50);
  expect(rows[0].on_hand).toBe(0);
});

it('does not fail orders that touch the same products in a different order', async () => {
  const results = await Promise.all(
    Array.from({ length: 40 }, (_, i) =>
      order(i, i % 2 === 0 ? [{ sku: 'A', qty: 1 }, { sku: 'B', qty: 1 }] : [{ sku: 'B', qty: 1 }, { sku: 'A', qty: 1 }]),
    ),
  );
  expect(results.map((x) => x.statusCode).filter((s) => s !== 201)).toEqual([]);
  const { rows } = await db.pool.query(`SELECT sku, on_hand FROM stock WHERE sku IN ('A', 'B') ORDER BY sku`);
  expect(rows).toEqual([{ sku: 'A', on_hand: 960 }, { sku: 'B', on_hand: 960 }]);
});
