import type { Queryable } from '../lib/db.ts';

export interface Invoice {
  id: number;
  tenantId: string;
  number: string;
  customerId: number;
  orderId: number;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  issuedAt: Date;
}

export interface InvoiceLine {
  lineNo: number;
  description: string;
  amountMinor: number;
}

export const INVOICE_COLS = `id, tenant_id AS "tenantId", number, customer_id AS "customerId", order_id AS "orderId", currency,
  subtotal_minor AS "subtotalMinor", discount_minor AS "discountMinor", tax_minor AS "taxMinor", total_minor AS "totalMinor", issued_at AS "issuedAt"`;

export async function getInvoice(db: Queryable, tenantId: string, id: number): Promise<Invoice | null> {
  const { rows } = await db.query<Invoice>(`SELECT ${INVOICE_COLS} FROM invoices WHERE tenant_id = $1 AND id = $2`, [tenantId, id]);
  return rows[0] ?? null;
}

export async function getInvoiceLines(db: Queryable, invoiceId: number): Promise<InvoiceLine[]> {
  const { rows } = await db.query<InvoiceLine>(
    'SELECT line_no AS "lineNo", description, amount_minor AS "amountMinor" FROM invoice_lines WHERE invoice_id = $1 ORDER BY line_no',
    [invoiceId],
  );
  return rows;
}

export async function nextInvoiceNumber(db: Queryable, tenantId: string): Promise<string> {
  const { rows } = await db.query<{ last_no: number }>(
    `INSERT INTO invoice_counters (tenant_id, last_no) VALUES ($1, 1)
     ON CONFLICT (tenant_id) DO UPDATE SET last_no = invoice_counters.last_no + 1 RETURNING last_no`,
    [tenantId],
  );
  return `INV-${String(rows[0]!.last_no).padStart(6, '0')}`;
}
