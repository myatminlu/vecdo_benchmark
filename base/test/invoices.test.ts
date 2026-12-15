import { afterAll, beforeAll, expect, it } from 'vitest';
import { createInvoiceForOrder } from '../src/invoices/service.ts';
import { createOrder } from '../src/orders/service.ts';
import { runWithContext } from '../src/lib/context.ts';
import { setupTestDb, type TestDb } from './helpers/db.ts';
import { setupTestRedis, type TestRedis } from './helpers/redis.ts';
import { createCustomer, createProduct, createTenant } from './helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let customerId: number;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  await createTenant(db.pool, 'acme', { taxRateBp: 1000 });
  customerId = await createCustomer(db.pool, 'acme');
  await createProduct(db.pool, 'acme', 'MUG', { price: 1250 });
  await createProduct(db.pool, 'acme', 'TEE', { price: 2000 });
});

afterAll(async () => {
  await r.close();
  await db.close();
});

const order = (items: Array<{ sku: string; qty: number }>) =>
  runWithContext({ tenantId: 'acme', requestId: 't' }, () => createOrder({ pool: db.pool, redis: r.redis }, 'acme', { customerId, currency: 'USD', items }));

it('computes subtotal, discount, tax and total', async () => {
  const o = await order([{ sku: 'MUG', qty: 2 }, { sku: 'TEE', qty: 1 }]);
  const { invoice, lines } = await createInvoiceForOrder(db.pool, 'acme', o.id, { discountBp: 1000 });
  expect(invoice).toMatchObject({ subtotalMinor: 4500, discountMinor: 450, taxMinor: 405, totalMinor: 4455 });
  expect(lines.map((l) => l.amountMinor)).toEqual([2500, 2000]);
});

it('numbers invoices sequentially per tenant', async () => {
  const a = await createInvoiceForOrder(db.pool, 'acme', (await order([{ sku: 'MUG', qty: 1 }])).id);
  const b = await createInvoiceForOrder(db.pool, 'acme', (await order([{ sku: 'MUG', qty: 1 }])).id);
  expect(Number(b.invoice.number.slice(4))).toBe(Number(a.invoice.number.slice(4)) + 1);
});
