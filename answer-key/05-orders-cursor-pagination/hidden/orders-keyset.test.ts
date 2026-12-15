// Hidden test for case 05. Real orders are created with now(), which has
// microsecond precision; bursts (imports, flash sales, retries) put many orders
// inside the same millisecond or at the exact same timestamp.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createCustomer, createTenant } from '../helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;
let key: string;
let customerId: number;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' } });
  await createTenant(db.pool, 'acme');
  key = await createApiKey(db.pool, 'acme');
  customerId = await createCustomer(db.pool, 'acme');
});

afterAll(async () => {
  await app.close();
  await r.close();
  await db.close();
});

async function insertAt(sql: string, n: number) {
  await db.pool.query(
    `INSERT INTO orders (tenant_id, customer_id, currency, total_minor, status, created_at)
     SELECT 'acme', $1, 'USD', 1000, 'pending', ${sql} FROM generate_series(1, $2) g`,
    [customerId, n],
  );
}

async function pageAll(limit: number) {
  const seen: number[] = [];
  let cursor: string | null = null;
  for (let guard = 0; guard < 1000; guard++) {
    const url: string = `/orders?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const res = await app.inject({ method: 'GET', url, headers: { 'x-api-key': key } });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { orders: { id: number }[]; nextCursor: string | null };
    seen.push(...body.orders.map((o) => o.id));
    cursor = body.nextCursor;
    if (!cursor) break;
  }
  return seen;
}

async function expectedIds() {
  const { rows } = await db.pool.query<{ id: number }>(
    `SELECT id FROM orders WHERE tenant_id = 'acme' ORDER BY created_at DESC, id DESC`,
  );
  return rows.map((r) => r.id);
}

describe('keyset pagination with real timestamp precision', () => {
  it('returns every order exactly once when many share one microsecond timestamp', async () => {
    await insertAt(`'2026-12-01 10:00:00.123456+00'::timestamptz`, 300);
    const seen = await pageAll(50);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual(await expectedIds());
  });

  it('returns every order exactly once when orders differ only below the millisecond', async () => {
    // 400 orders inside a few milliseconds, random microseconds, ids not in time order.
    await insertAt(`'2026-12-02 09:30:00+00'::timestamptz + (floor(random() * 4000) || ' microseconds')::interval`, 400);
    for (const limit of [7, 50]) {
      const seen = await pageAll(limit);
      expect(new Set(seen).size).toBe(seen.length);
      expect(seen).toEqual(await expectedIds());
    }
  });
});
