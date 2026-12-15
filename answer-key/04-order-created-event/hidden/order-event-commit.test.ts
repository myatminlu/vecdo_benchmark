// Hidden test for case 04: the event and the order commit must agree.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { EVENTS_KEY } from '../../src/lib/queue.ts';
import { createRedis, type Redis } from '../../src/lib/redis.ts';
import type { Pool } from '../../src/lib/db.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { REDIS_URL, setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createCustomer, createProduct, createTenant } from '../helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let key: string;
let customerId: number;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  await createTenant(db.pool, 'acme');
  customerId = await createCustomer(db.pool, 'acme');
  key = await createApiKey(db.pool, 'acme');
  await createProduct(db.pool, 'acme', 'MUG', { price: 1250 });
});

afterAll(async () => {
  await r.close();
  await db.close();
});

/** A pool whose COMMIT is slow (e.g. synchronous replication) or fails. */
function faultyPool(mode: 'slow' | 'fail'): Pool {
  const pool = db.extraPool();
  pool.on('connect', (client) => {
    const q = client.query.bind(client) as (...a: unknown[]) => Promise<unknown>;
    (client as unknown as { query: unknown }).query = async (...a: unknown[]) => {
      if (a[0] === 'COMMIT') {
        if (mode === 'slow') await new Promise((res) => setTimeout(res, 400));
        else {
          await q('ROLLBACK');
          throw Object.assign(new Error('could not serialize access due to concurrent update'), { code: '40001' });
        }
      }
      return q(...a);
    };
  });
  return pool;
}

const post = (app: ReturnType<typeof buildApp>) =>
  app.inject({ method: 'POST', url: '/orders', headers: { 'x-api-key': key }, payload: { customerId, currency: 'USD', items: [{ sku: 'MUG', qty: 1 }] } });

async function drainEvents(): Promise<Array<{ type: string; payload: { orderId: number } }>> {
  const raw = await r.redis.lrange(EVENTS_KEY, 0, -1);
  await r.redis.del(EVENTS_KEY);
  return raw.map((x) => JSON.parse(x));
}

it('a consumer that gets order.created can read the order', async () => {
  const app = buildApp({ pool: faultyPool('slow'), redis: r.redis, config: { paymentWebhookSecret: 'x' } });
  const consumer: Redis = createRedis(REDIS_URL, r.prefix);
  try {
    const pending = post(app);
    const popped = await consumer.brpop(EVENTS_KEY, 5);
    expect(popped).not.toBeNull();
    const event = JSON.parse(popped![1]);
    const seen = await db.pool.query('SELECT id FROM orders WHERE id = $1', [event.payload.orderId]);
    expect(seen.rowCount).toBe(1);
    expect((await pending).statusCode).toBe(201);
  } finally {
    consumer.disconnect();
    await app.close();
  }
});

it('publishes nothing for an order whose transaction did not commit', async () => {
  await drainEvents();
  const app = buildApp({ pool: faultyPool('fail'), redis: r.redis, config: { paymentWebhookSecret: 'x' } });
  try {
    const res = await post(app);
    expect(res.statusCode).toBeGreaterThanOrEqual(500);
    await new Promise((res2) => setTimeout(res2, 200));
    const events = await drainEvents();
    for (const e of events) {
      const exists = await db.pool.query('SELECT 1 FROM orders WHERE id = $1', [e.payload.orderId]);
      expect(exists.rowCount, `event for order ${e.payload.orderId} that does not exist`).toBe(1);
    }
  } finally {
    await app.close();
  }
});

it('does not fail the request after the order is committed when Redis is briefly unavailable', async () => {
  let failures = 1;
  const flaky = new Proxy(r.redis, {
    get(target, prop, recv) {
      if (prop === 'lpush' && failures > 0) {
        failures -= 1;
        return () => Promise.reject(new Error('connect ECONNREFUSED'));
      }
      return Reflect.get(target, prop, recv);
    },
  });
  const app = buildApp({ pool: db.pool, redis: flaky, config: { paymentWebhookSecret: 'x' } });
  try {
    const before = (await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n;
    const res = await post(app);
    const after = (await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n;
    // Either the order exists and the client is told so, or neither happened. Never "500 but the order exists".
    if (res.statusCode >= 500) expect(after).toBe(before);
    // Checkout must not depend on Redis being up.
    expect(res.statusCode).toBe(201);
    expect(after).toBe(before + 1);
  } finally {
    await app.close();
  }
});
