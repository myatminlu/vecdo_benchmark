import type { Pool } from '../lib/db.ts';
import { withTransaction } from '../lib/db.ts';
import { applyBasisPoints } from '../lib/money.ts';
import { badRequest, notFound } from '../lib/errors.ts';
import { getOrder, itemsForOrder } from '../orders/repo.ts';
import { INVOICE_COLS, nextInvoiceNumber, type Invoice, type InvoiceLine } from './repo.ts';

export interface InvoiceOptions {
  /** Order-level discount in basis points (e.g. 1500 = 15% off). */
  discountBp?: number;
}

export async function createInvoiceForOrder(pool: Pool, tenantId: string, orderId: number, opts: InvoiceOptions = {}): Promise<{ invoice: Invoice; lines: InvoiceLine[] }> {
  const discountBp = opts.discountBp ?? 0;
  if (!Number.isInteger(discountBp) || discountBp < 0 || discountBp > 10_000) throw badRequest('discountBp must be 0..10000');

  return withTransaction(pool, async (client) => {
    const order = await getOrder(client, tenantId, orderId);
    if (!order) throw notFound('order not found');
    const items = await itemsForOrder(client, orderId);
    const { rows: t } = await client.query<{ tax_rate_bp: number }>('SELECT tax_rate_bp FROM tenants WHERE id = $1', [tenantId]);
    const taxRateBp = t[0]!.tax_rate_bp;

    const subtotal = items.reduce((s, i) => s + i.qty * i.unitPriceMinor, 0);
    const discount = applyBasisPoints(subtotal, discountBp);
    const tax = applyBasisPoints(subtotal - discount, taxRateBp);
    const total = subtotal - discount + tax;

    const number = await nextInvoiceNumber(client, tenantId);
    const { rows } = await client.query<Invoice>(
      `INSERT INTO invoices (tenant_id, number, customer_id, order_id, currency, subtotal_minor, discount_minor, tax_minor, total_minor)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${INVOICE_COLS}`,
      [tenantId, number, order.customerId, order.id, order.currency, subtotal, discount, tax, total],
    );
    const invoice = rows[0]!;

    const lines: InvoiceLine[] = items.map((it, idx) => ({ lineNo: idx + 1, description: `${it.sku} x ${it.qty}`, amountMinor: it.qty * it.unitPriceMinor }));
    for (const l of lines) {
      await client.query('INSERT INTO invoice_lines (invoice_id, line_no, description, amount_minor) VALUES ($1, $2, $3, $4)', [
        invoice.id,
        l.lineNo,
        l.description,
        l.amountMinor,
      ]);
    }
    return { invoice, lines };
  });
}
