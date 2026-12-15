import { afterAll, beforeAll, expect, it } from 'vitest';
import { dailySales } from '../src/reports/daily.ts';
import { setupTestDb, type TestDb } from './helpers/db.ts';
import { createCustomer, createTenant, insertOrderRow } from './helpers/fixtures.ts';

let db: TestDb;
let c: number;

beforeAll(async () => {
  db = await setupTestDb();
  await createTenant(db.pool, 'acme');
  c = await createCustomer(db.pool, 'acme');
});

afterAll(() => db.close());

it('sums one day by currency and skips cancelled orders', async () => {
  await insertOrderRow(db.pool, 'acme', c, { total: 1000, createdAt: '2026-06-10T00:00:00Z' });
  await insertOrderRow(db.pool, 'acme', c, { total: 2500, createdAt: '2026-06-10T23:59:59Z' });
  await insertOrderRow(db.pool, 'acme', c, { total: 700, currency: 'EUR', createdAt: '2026-06-10T12:00:00Z' });
  await insertOrderRow(db.pool, 'acme', c, { total: 9999, createdAt: '2026-06-10T12:00:00Z', status: 'cancelled' });
  await insertOrderRow(db.pool, 'acme', c, { total: 5000, createdAt: '2026-06-11T00:00:00Z' });
  expect(await dailySales(db.pool, 'acme', '2026-06-10')).toEqual({ day: '2026-06-10', orders: 3, byCurrency: { USD: 3500, EUR: 700 } });
});
