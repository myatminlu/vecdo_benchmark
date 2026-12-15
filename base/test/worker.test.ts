import { afterAll, beforeAll, expect, it } from 'vitest';
import { processBatch } from '../src/jobs/worker.ts';
import { enqueue, takeBatch } from '../src/lib/queue.ts';
import { setupTestDb, type TestDb } from './helpers/db.ts';
import { setupTestRedis, type TestRedis } from './helpers/redis.ts';
import { createCustomer, createTenant } from './helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  await createTenant(db.pool, 'acme');
});

afterAll(async () => {
  await r.close();
  await db.close();
});

it('applies subscription jobs in order', async () => {
  const c = await createCustomer(db.pool, 'acme');
  await enqueue(r.redis, { type: 'subscription.changed', tenantId: 'acme', payload: { customerId: c, plan: 'pro', seats: 3 } });
  await enqueue(r.redis, { type: 'subscription.changed', tenantId: 'acme', payload: { customerId: c, plan: 'team', seats: 10 } });
  await enqueue(r.redis, { type: 'subscription.cancelled', tenantId: 'acme', payload: { customerId: c } });
  const jobs = await takeBatch(r.redis, 10);
  const res = await processBatch({ pool: db.pool, redis: r.redis }, jobs);
  expect(res).toEqual({ ok: 3, failed: [] });
  const { rows } = await db.pool.query('SELECT plan, seats, status FROM subscriptions WHERE customer_id = $1', [c]);
  expect(rows[0]).toEqual({ plan: 'team', seats: 10, status: 'cancelled' });
  const audit = await db.pool.query('SELECT count(*)::int AS n FROM audit_log');
  expect(audit.rows[0].n).toBe(3);
});

it('reports failed jobs without stopping the batch', async () => {
  const c = await createCustomer(db.pool, 'acme');
  const res = await processBatch({ pool: db.pool, redis: r.redis }, [
    { id: '1', type: 'nope', tenantId: 'acme', payload: {}, enqueuedAt: '' },
    { id: '2', type: 'subscription.changed', tenantId: 'acme', payload: { customerId: c, plan: 'pro', seats: 1 }, enqueuedAt: '' },
  ]);
  expect(res.ok).toBe(1);
  expect(res.failed).toHaveLength(1);
});
