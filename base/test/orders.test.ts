import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { setupTestDb, type TestDb } from './helpers/db.ts';
import { setupTestRedis, type TestRedis } from './helpers/redis.ts';
import { createApiKey, createCustomer, createProduct, createTenant } from './helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;
let staffKey: string;
let customerKey: string;
let customerId: number;
let otherCustomerId: number;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'whsec_test' } });
  await createTenant(db.pool, 'acme');
  customerId = await createCustomer(db.pool, 'acme', 'Ada');
  otherCustomerId = await createCustomer(db.pool, 'acme', 'Bob');
  staffKey = await createApiKey(db.pool, 'acme', 'staff');
  customerKey = await createApiKey(db.pool, 'acme', 'customer', customerId);
  await createProduct(db.pool, 'acme', 'MUG', { price: 1250, onHand: 10 });
  await createProduct(db.pool, 'acme', 'TEE', { price: 2000, onHand: 5 });
});

afterAll(async () => {
  await app.close();
  await r.close();
  await db.close();
});

describe('orders', () => {
  it('creates an order priced from the catalog', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/orders',
      headers: { 'x-api-key': staffKey },
      payload: { customerId, currency: 'usd', items: [{ sku: 'MUG', qty: 2 }, { sku: 'TEE', qty: 1 }] },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ customerId, currency: 'USD', totalMinor: 4500, status: 'pending' });
  });

  it('rejects unknown skus and leaves nothing behind', async () => {
    const before = await db.pool.query('SELECT count(*)::int AS n FROM orders');
    const res = await app.inject({
      method: 'POST',
      url: '/orders',
      headers: { 'x-api-key': staffKey },
      payload: { customerId, currency: 'USD', items: [{ sku: 'MUG', qty: 1 }, { sku: 'NOPE', qty: 1 }] },
    });
    expect(res.statusCode).toBe(400);
    const after = await db.pool.query('SELECT count(*)::int AS n FROM orders');
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it('customer keys always order for their own customer', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/orders',
      headers: { 'x-api-key': customerKey },
      payload: { customerId: otherCustomerId, currency: 'USD', items: [{ sku: 'MUG', qty: 1 }] },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().customerId).toBe(customerId);
  });

  it('lists newest first and pages with offset', async () => {
    for (let i = 0; i < 3; i++) {
      await app.inject({ method: 'POST', url: '/orders', headers: { 'x-api-key': staffKey }, payload: { customerId, currency: 'USD', items: [{ sku: 'TEE', qty: 1 }] } });
    }
    const first = await app.inject({ method: 'GET', url: '/orders?limit=2', headers: { 'x-api-key': staffKey } });
    const body = first.json();
    expect(body.orders).toHaveLength(2);
    expect(body.nextOffset).toBe(2);
    expect(new Date(body.orders[0].createdAt) >= new Date(body.orders[1].createdAt)).toBe(true);
  });

  it('hides other customers orders from customer keys', async () => {
    const res = await app.inject({ method: 'GET', url: '/orders', headers: { 'x-api-key': customerKey } });
    for (const o of res.json().orders) expect(o.customerId).toBe(customerId);
  });

  it('returns 401 without a key', async () => {
    const res = await app.inject({ method: 'GET', url: '/orders' });
    expect(res.statusCode).toBe(401);
  });
});
