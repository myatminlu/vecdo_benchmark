// Hidden test for case 06. Runs the worker the way production does: a worker
// process with the default pool (createPool, max 10) and default concurrency,
// draining a real backlog through runWorker's batch size of 100.
import { afterAll, beforeAll, expect, it } from 'vitest';
import pg from 'pg';
import { processBatch } from '../../src/jobs/worker.ts';
import { createPool, type Pool } from '../../src/lib/db.ts';
import { enqueue, takeBatch } from '../../src/lib/queue.ts';
import { DATABASE_URL, setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createCustomer, createTenant } from '../helpers/fixtures.ts';

const APP_NAME = `hidden06_${process.pid}`;
let db: TestDb;
let r: TestRedis;
let workerPool: Pool;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  await createTenant(db.pool, 'acme');
  // Same pool settings the worker process gets in production (createPool defaults).
  workerPool = createPool(DATABASE_URL, { options: `-c search_path=${db.schema}`, application_name: APP_NAME });
  workerPool.on('error', () => undefined);
});

afterAll(async () => {
  // If the worker is stuck, its pool never drains; kill its sessions so the file can finish.
  const admin = new pg.Client({ connectionString: DATABASE_URL });
  await admin.connect();
  await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = $1', [APP_NAME]);
  await admin.end();
  void workerPool.end().catch(() => undefined);
  await r.close();
  await db.close();
}, 60_000);

function withDeadline<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} did not finish within ${ms} ms`)), ms)),
  ]);
}

it('drains a 2,000-job backlog with default settings', async () => {
  const customers: number[] = [];
  for (let i = 0; i < 200; i++) customers.push(await createCustomer(db.pool, 'acme'));

  // Each customer: upgrade, change seats, cancel, resubscribe, ... (10 jobs), enqueued back to back,
  // the way a burst of plan changes for one account arrives.
  const expected = new Map<number, { plan: string; seats: number; status: string }>();
  for (const c of customers) {
    let state = { plan: '', seats: 0, status: '' };
    for (let k = 0; k < 10; k++) {
      if (k % 4 === 3) {
        await enqueue(r.redis, { type: 'subscription.cancelled', tenantId: 'acme', payload: { customerId: c } });
        state = { ...state, status: 'cancelled' };
      } else {
        const plan = ['starter', 'pro', 'team'][k % 3]!;
        const seats = c % 50 + k;
        await enqueue(r.redis, { type: 'subscription.changed', tenantId: 'acme', payload: { customerId: c, plan, seats } });
        state = { plan, seats, status: 'active' };
      }
    }
    expected.set(c, state);
  }

  const drain = async () => {
    let total = 0;
    for (;;) {
      const jobs = await takeBatch(r.redis, 100);
      if (jobs.length === 0) return total;
      const res = await processBatch({ pool: workerPool, redis: r.redis }, jobs);
      expect(res.failed).toEqual([]);
      total += res.ok;
    }
  };
  const processed = await withDeadline(drain(), 20_000, 'draining 2,000 jobs');
  expect(processed).toBe(2000);

  const { rows } = await db.pool.query<{ c: number; plan: string; seats: number; status: string }>(
    'SELECT customer_id AS "c", plan, seats, status FROM subscriptions',
  );
  expect(rows).toHaveLength(200);
  for (const row of rows) expect({ plan: row.plan, seats: row.seats, status: row.status }).toEqual(expected.get(row.c));
  const audit = await db.pool.query('SELECT count(*)::int AS n FROM audit_log');
  expect(audit.rows[0].n).toBe(2000);
}, 45_000);
