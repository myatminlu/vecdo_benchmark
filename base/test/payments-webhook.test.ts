import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { signPayload, verifySignature } from '../src/payments/signature.ts';
import { setupTestDb, type TestDb } from './helpers/db.ts';
import { setupTestRedis, type TestRedis } from './helpers/redis.ts';

const SECRET = 'whsec_test';
let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: SECRET } });
});

afterAll(async () => {
  await app.close();
  await r.close();
  await db.close();
});

it('verifies signatures with a tolerance window', () => {
  const body = '{"a":1}';
  const header = signPayload(SECRET, body, 1_000_000);
  expect(verifySignature(SECRET, body, header, 1_000_100)).toBe(true);
  expect(verifySignature(SECRET, body, header, 1_000_400)).toBe(false);
  expect(verifySignature('other', body, header, 1_000_100)).toBe(false);
  expect(verifySignature(SECRET, '{"a":2}', header, 1_000_100)).toBe(false);
});

it('rejects unsigned webhooks', async () => {
  const res = await app.inject({ method: 'POST', url: '/webhooks/payments', headers: { 'content-type': 'application/json' }, payload: '{}' });
  expect(res.statusCode).toBe(400);
});
