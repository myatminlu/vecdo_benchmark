// Hidden test for case 07. The e-invoicing validator's rule: lines must add up to the
// header exactly. Real carts have odd prices, several lines and discounts like 33.33%.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createInvoiceForOrder } from '../../src/invoices/service.ts';
import { getInvoiceLines } from '../../src/invoices/repo.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { createCustomer, createTenant, insertOrderRow } from '../helpers/fixtures.ts';

let db: TestDb;
const TAX_RATES = [0, 700, 825, 1000, 1900, 2000, 2100];
const DISCOUNTS = [0, 333, 500, 1000, 1250, 1500, 2500, 3333, 5000];
const customers = new Map<string, number>();

// Small deterministic PRNG so failures are reproducible.
let seed = 0x5eed;
function rand(n: number): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed % n;
}

beforeAll(async () => {
  db = await setupTestDb();
  for (const rate of TAX_RATES) {
    const t = `t${rate}`;
    await createTenant(db.pool, t, { taxRateBp: rate });
    customers.set(t, await createCustomer(db.pool, t));
  }
});

afterAll(async () => {
  await db.close();
});

async function randomOrder(tenant: string): Promise<number> {
  const orderId = await insertOrderRow(db.pool, tenant, customers.get(tenant)!);
  const lineCount = 1 + rand(8);
  for (let i = 0; i < lineCount; i++) {
    const unit = 1 + rand(20000); // 0.01 .. 200.00
    const qty = 1 + rand(5);
    await db.pool.query('INSERT INTO order_items (order_id, tenant_id, sku, qty, unit_price_minor) VALUES ($1, $2, $3, $4, $5)', [
      orderId,
      tenant,
      `SKU${i}`,
      qty,
      unit,
    ]);
  }
  return orderId;
}

it('line breakdowns reconcile with the invoice header on 600 random invoices', async () => {
  const failures: string[] = [];
  for (let n = 0; n < 600; n++) {
    const tenant = `t${TAX_RATES[rand(TAX_RATES.length)]}`;
    const discountBp = DISCOUNTS[rand(DISCOUNTS.length)]!;
    const orderId = await randomOrder(tenant);
    const { invoice } = await createInvoiceForOrder(db.pool, tenant, orderId, { discountBp });
    const lines = await getInvoiceLines(db.pool, invoice.id);
    const taxRate = Number(tenant.slice(1));

    const sum = (f: (l: (typeof lines)[number]) => number) => lines.reduce((s, l) => s + Number(f(l)), 0);
    const problems: string[] = [];
    if (sum((l) => l.amountMinor) !== invoice.subtotalMinor) problems.push('amounts != subtotal');
    if (sum((l) => l.discountMinor) !== invoice.discountMinor) problems.push(`discounts ${sum((l) => l.discountMinor)} != ${invoice.discountMinor}`);
    if (sum((l) => l.taxMinor) !== invoice.taxMinor) problems.push(`tax ${sum((l) => l.taxMinor)} != ${invoice.taxMinor}`);
    if (sum((l) => l.grossMinor) !== invoice.totalMinor) problems.push(`gross ${sum((l) => l.grossMinor)} != ${invoice.totalMinor}`);
    for (const l of lines) {
      if (l.netMinor !== l.amountMinor - l.discountMinor) problems.push(`line ${l.lineNo} net`);
      if (l.grossMinor !== l.netMinor + l.taxMinor) problems.push(`line ${l.lineNo} gross`);
      // Each line's share must be within one minor unit of its exact proportional share.
      if (Math.abs(l.discountMinor - (l.amountMinor * discountBp) / 10_000) >= 1) problems.push(`line ${l.lineNo} discount share`);
      if (Math.abs(l.taxMinor - (l.netMinor * taxRate) / 10_000) >= 1) problems.push(`line ${l.lineNo} tax share`);
      if (l.discountMinor < 0 || l.taxMinor < 0) problems.push(`line ${l.lineNo} negative`);
    }
    if (problems.length) failures.push(`${invoice.number} (${tenant}, ${discountBp}bp, ${lines.length} lines): ${problems.join('; ')}`);
  }
  expect(failures.slice(0, 10)).toEqual([]);
}, 120_000);
