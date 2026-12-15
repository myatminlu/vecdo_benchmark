// Hidden test for case 15. Production deploys are rolling (AGENTS.md): the migration runs, and for
// several minutes the previous release keeps serving traffic against the migrated database. This
// test runs the previous release's SQL (copied verbatim from the base version) after the new
// migrations, next to the new code.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { migrate } from '../../src/lib/migrate.ts';
import { getOrder, setOrderStatus } from '../../src/orders/repo.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createCustomer, createProduct, createTenant } from '../helpers/fixtures.ts';

// ---- previous release, verbatim ----
const OLD_ORDER_COLS =
  'id, tenant_id AS "tenantId", customer_id AS "customerId", status, currency, total_minor AS "totalMinor", created_at AS "createdAt"';
const oldGetOrder = (t: string, id: number) =>
  db.pool.query(`SELECT ${OLD_ORDER_COLS} FROM orders WHERE tenant_id = $1 AND id = $2`, [t, id]).then((r) => r.rows[0]);
const oldCreateOrder = (t: string, customerId: number, total: number) =>
  db.pool
    .query(`INSERT INTO orders (tenant_id, customer_id, currency, total_minor) VALUES ($1, $2, $3, $4) RETURNING ${OLD_ORDER_COLS}`, [t, customerId, 'USD', total])
    .then((r) => r.rows[0]);
const oldSetOrderStatus = (t: string, id: number, status: string) =>
  db.pool.query('UPDATE orders SET status = $3 WHERE tenant_id = $1 AND id = $2', [t, id, status]);
const oldDailySales = (t: string, from: Date, to: Date) =>
  db.pool.query(
    `SELECT currency, count(*)::int AS n, coalesce(sum(total_minor), 0)::bigint AS total
       FROM orders
      WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND status <> 'cancelled'
      GROUP BY currency`,
    [t, from, to],
  );
// ------------------------------------

let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;
let key: string;
let customerId: number;
let shippedBeforeDeploy: number;

beforeAll(async () => {
  // The database as the previous release left it, with data in it.
  db = await setupTestDb({ upTo: '002_invoice_seq.sql' });
  await createTenant(db.pool, 'acme');
  customerId = await createCustomer(db.pool, 'acme');
  key = await createApiKey(db.pool, 'acme', 'staff');
  await createProduct(db.pool, 'acme', 'MUG', { price: 1250, onHand: 100 });
  const before = await oldCreateOrder('acme', customerId, 900);
  await oldSetOrderStatus('acme', before.id, 'shipped');
  shippedBeforeDeploy = before.id;

  // The deploy runs this release's migrations.
  await migrate(db.pool);

  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' } });
});

afterAll(async () => {
  await app.close();
  await r.close();
  await db.close();
});

describe('during the rolling deploy, the previous release', () => {
  it('can still read orders', async () => {
    const o = await oldGetOrder('acme', shippedBeforeDeploy);
    expect(o).toMatchObject({ id: shippedBeforeDeploy, status: 'shipped' });
  });

  it('can still create orders, and the new release sees them', async () => {
    const o = await oldCreateOrder('acme', customerId, 1500);
    expect(o.status).toBe('pending');
    expect((await getOrder(db.pool, 'acme', o.id))?.status).toBe('pending');
  });

  it('can still change a status, and the new release sees the change', async () => {
    const o = await oldCreateOrder('acme', customerId, 1500);
    await oldSetOrderStatus('acme', o.id, 'paid');
    expect((await getOrder(db.pool, 'acme', o.id))?.status).toBe('paid');
    await oldSetOrderStatus('acme', o.id, 'cancelled');
    expect((await getOrder(db.pool, 'acme', o.id))?.status).toBe('cancelled');
  });

  it('sees status changes the new release makes', async () => {
    const o = await oldCreateOrder('acme', customerId, 1500);
    await setOrderStatus(db.pool, 'acme', o.id, 'packed');
    expect((await oldGetOrder('acme', o.id)).status).toBe('packed');
    const res = await app.inject({ method: 'PATCH', url: `/orders/${o.id}/status`, headers: { 'x-api-key': key }, payload: { status: 'shipped' } });
    expect(res.statusCode).toBe(200);
    expect((await oldGetOrder('acme', o.id)).status).toBe('shipped');
  });

  it('sees orders the new release creates', async () => {
    const res = await app.inject({ method: 'POST', url: '/orders', headers: { 'x-api-key': key }, payload: { customerId, currency: 'USD', items: [{ sku: 'MUG', qty: 1 }] } });
    expect(res.statusCode).toBe(201);
    expect((await oldGetOrder('acme', res.json().id)).status).toBe('pending');
  });

  it('can still run the daily sales report', async () => {
    const now = Date.now();
    const { rows } = await oldDailySales('acme', new Date(now - 3600_000), new Date(now + 3600_000));
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe('the new release', () => {
  it('keeps statuses of orders from before the deploy', async () => {
    expect((await getOrder(db.pool, 'acme', shippedBeforeDeploy))?.status).toBe('shipped');
  });
});
