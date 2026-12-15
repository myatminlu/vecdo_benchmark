// Hidden test for case 13. Tenants share SKUs all the time ("GIFT-50", "SHIPPING", "MUG").
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createCustomer, createProduct, createTenant } from '../helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;
let keyA: string;
let keyB: string;
let custB: number;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' } });
  await createTenant(db.pool, 'shop_a');
  await createTenant(db.pool, 'shop_b');
  keyA = await createApiKey(db.pool, 'shop_a');
  keyB = await createApiKey(db.pool, 'shop_b');
  custB = await createCustomer(db.pool, 'shop_b');
  await createProduct(db.pool, 'shop_a', 'GIFT-50', { price: 5000 });
  await createProduct(db.pool, 'shop_b', 'GIFT-50', { price: 4500 });
  await createProduct(db.pool, 'shop_a', 'SHIPPING', { price: 990 });
});

afterAll(async () => {
  await app.close();
  await r.close();
  await db.close();
});

const price = (key: string, sku: string) => app.inject({ method: 'GET', url: `/products/${sku}/price`, headers: { 'x-api-key': key } });

it("one tenant's cached price is never served to another tenant", async () => {
  expect((await price(keyA, 'GIFT-50')).json().amountMinor).toBe(5000);
  expect((await price(keyB, 'GIFT-50')).json().amountMinor).toBe(4500);
  expect((await price(keyA, 'GIFT-50')).json().amountMinor).toBe(5000);
});

it("checkout charges the tenant's own price after another tenant warmed the cache", async () => {
  await price(keyA, 'GIFT-50');
  const res = await app.inject({
    method: 'POST',
    url: '/orders',
    headers: { 'x-api-key': keyB },
    payload: { customerId: custB, currency: 'USD', items: [{ sku: 'GIFT-50', qty: 2 }] },
  });
  expect(res.statusCode).toBe(201);
  expect(res.json().totalMinor).toBe(9000);
});

it("a tenant without the SKU does not get another tenant's price", async () => {
  expect((await price(keyA, 'SHIPPING')).statusCode).toBe(200);
  expect((await price(keyB, 'SHIPPING')).statusCode).toBe(404);
});

it("a price update in one tenant does not change another tenant's cached view", async () => {
  await price(keyB, 'GIFT-50');
  await app.inject({ method: 'PUT', url: '/products/GIFT-50/price', headers: { 'x-api-key': keyA }, payload: { currency: 'USD', amountMinor: 5200 } });
  expect((await price(keyA, 'GIFT-50')).json().amountMinor).toBe(5200);
  expect((await price(keyB, 'GIFT-50')).json().amountMinor).toBe(4500);
});
