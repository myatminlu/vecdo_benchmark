import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { setupTestDb, type TestDb } from './helpers/db.ts';
import { setupTestRedis, type TestRedis } from './helpers/redis.ts';
import { createApiKey, createProduct, createTenant } from './helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;
let staffKey: string;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' } });
  await createTenant(db.pool, 'acme');
  staffKey = await createApiKey(db.pool, 'acme');
  await createProduct(db.pool, 'acme', 'MUG', { price: 1250 });
});

afterAll(async () => {
  await app.close();
  await r.close();
  await db.close();
});

it('reads and updates a price', async () => {
  const get = () => app.inject({ method: 'GET', url: '/products/MUG/price?currency=usd', headers: { 'x-api-key': staffKey } });
  expect((await get()).json()).toEqual({ sku: 'MUG', currency: 'USD', amountMinor: 1250 });
  const put = await app.inject({ method: 'PUT', url: '/products/MUG/price', headers: { 'x-api-key': staffKey }, payload: { currency: 'USD', amountMinor: 1400 } });
  expect(put.statusCode).toBe(200);
  expect((await get()).json().amountMinor).toBe(1400);
});

it('404s for a missing price', async () => {
  const res = await app.inject({ method: 'GET', url: '/products/MUG/price?currency=EUR', headers: { 'x-api-key': staffKey } });
  expect(res.statusCode).toBe(404);
});
