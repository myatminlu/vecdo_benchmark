// Hidden test for case 02: at-least-once, concurrent and out-of-order webhook delivery.
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { signPayload } from '../../src/payments/signature.ts';
import type { PaymentEvent } from '../../src/payments/types.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createCustomer, createTenant, insertOrderRow } from '../helpers/fixtures.ts';

const SECRET = 'whsec_hidden';
let db: TestDb;
let r: TestRedis;
let apps: Array<ReturnType<typeof buildApp>>;
let customerId: number;
let orderId: number;
let n = 0;

beforeAll(async () => {
  db = await setupTestDb({ max: 20 });
  r = await setupTestRedis();
  apps = [db.pool, db.extraPool(20)].map((pool) => buildApp({ pool, redis: r.redis, config: { paymentWebhookSecret: SECRET } }));
  await createTenant(db.pool, 'acme');
  customerId = await createCustomer(db.pool, 'acme');
});

beforeEach(async () => {
  orderId = await insertOrderRow(db.pool, 'acme', customerId, { total: 4200 });
});

afterAll(async () => {
  await Promise.all(apps.map((a) => a.close()));
  await r.close();
  await db.close();
});

function event(type: PaymentEvent['type'], created: number): PaymentEvent {
  n += 1;
  return { id: `evt_h${n}`, type, created, data: { payment_ref: `pay_h${orderId}`, tenant_id: 'acme', order_id: orderId, amount_minor: 4200 } };
}

function send(e: PaymentEvent, i = 0) {
  const body = JSON.stringify(e);
  return apps[i % apps.length]!.inject({
    method: 'POST',
    url: '/webhooks/payments',
    headers: { 'content-type': 'application/json', 'payflow-signature': signPayload(SECRET, body) },
    payload: body,
  });
}

const ledger = async () => (await db.pool.query('SELECT kind, amount_minor FROM ledger_entries WHERE order_id = $1 ORDER BY kind', [orderId])).rows;
const state = async () =>
  (
    await db.pool.query(
      `SELECT o.status AS order_status, p.status AS payment_status FROM orders o LEFT JOIN payments p ON p.order_id = o.id WHERE o.id = $1`,
      [orderId],
    )
  ).rows[0];

it('applies an event once when the provider delivers it concurrently', async () => {
  const e = event('payment.succeeded', 1_765_000_100);
  // Some deliveries may get a non-2xx and be retried by the provider; money must be recorded once.
  await Promise.all(Array.from({ length: 20 }, (_, i) => send(e, i)));
  await send(e); // a later retry
  expect(await ledger()).toEqual([{ kind: 'charge', amount_minor: 4200 }]);
});

it('ends refunded when the refund is delivered before the charge', async () => {
  const succeeded = event('payment.succeeded', 1_765_000_100);
  const refunded = event('payment.refunded', 1_765_000_900);
  await send(refunded);
  await send(succeeded);
  expect(await state()).toEqual({ order_status: 'refunded', payment_status: 'refunded' });
  expect(await ledger()).toEqual([
    { kind: 'charge', amount_minor: 4200 },
    { kind: 'refund', amount_minor: 4200 },
  ]);
});

it('does not let a late, older failure overwrite a success', async () => {
  const failed = event('payment.failed', 1_765_000_050);
  const succeeded = event('payment.succeeded', 1_765_000_100);
  await send(succeeded);
  await send(failed);
  expect(await state()).toEqual({ order_status: 'paid', payment_status: 'succeeded' });
  expect(await ledger()).toEqual([{ kind: 'charge', amount_minor: 4200 }]);
});
