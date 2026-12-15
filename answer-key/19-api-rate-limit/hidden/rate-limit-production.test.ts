// Hidden test for case 19. Production runs 3 API replicas behind a load balancer (AGENTS.md); the
// limit is per client, not per replica. And the second incident in the task: random keys from one IP.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { buildApp } from '../../src/app.ts';
import { poolStats } from '../../src/lib/db.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createTenant } from '../helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let key: string;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  await createTenant(db.pool, 'acme');
  key = await createApiKey(db.pool, 'acme');
});

afterAll(async () => {
  await r.close();
  await db.close();
});

const opts = { limit: 100, windowMs: 60_000 };

it('the limit holds across replicas behind the load balancer', async () => {
  // Three replicas sharing the database and Redis, as in production.
  const replicas = [0, 1, 2].map(() => buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' }, rateLimit: opts }));
  try {
    const codes: number[] = [];
    for (let i = 0; i < 240; i += 1) {
      const app = replicas[i % 3]!; // round robin
      codes.push((await app.inject({ method: 'GET', url: '/orders', headers: { 'x-api-key': key } })).statusCode);
    }
    const ok = codes.filter((c) => c === 200).length;
    expect(ok, `${ok} of 240 requests got through with a limit of 100`).toBeLessThanOrEqual(110);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(130);
  } finally {
    await Promise.all(replicas.map((a) => a.close()));
  }
});

it('random keys sprayed from one IP are limited, and stop costing database lookups', async () => {
  const app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' }, rateLimit: opts });
  try {
    const before = poolStats(db.pool).queries;
    const codes: number[] = [];
    for (let i = 0; i < 400; i += 1) {
      const res = await app.inject({ method: 'GET', url: '/orders', remoteAddress: '203.0.113.7', headers: { 'x-api-key': `sk_live_${randomBytes(8).toString('hex')}` } });
      codes.push(res.statusCode);
    }
    const lookups = poolStats(db.pool).queries - before;
    expect(codes.filter((c) => c === 429).length, 'guessed keys never hit the limit').toBeGreaterThanOrEqual(250);
    expect(lookups, `${lookups} database lookups for 400 guessed keys`).toBeLessThanOrEqual(150);
    // A legitimate client on another IP is not affected.
    const fresh = await createApiKey(db.pool, 'acme');
    const ok = await app.inject({ method: 'GET', url: '/orders', remoteAddress: '198.51.100.20', headers: { 'x-api-key': fresh } });
    expect(ok.statusCode).not.toBe(429);
  } finally {
    await app.close();
  }
});
