import { randomBytes } from 'node:crypto';
import type { Queryable } from '../../src/lib/db.ts';

export async function createTenant(db: Queryable, id: string, opts: { timezone?: string; taxRateBp?: number } = {}) {
  await db.query('INSERT INTO tenants (id, name, timezone, tax_rate_bp) VALUES ($1, $2, $3, $4)', [id, `Shop ${id}`, opts.timezone ?? 'UTC', opts.taxRateBp ?? 0]);
  return id;
}

export async function createCustomer(db: Queryable, tenantId: string, name = 'Ada'): Promise<number> {
  const email = `${name.toLowerCase()}-${randomBytes(3).toString('hex')}@example.com`;
  const { rows } = await db.query<{ id: number }>('INSERT INTO customers (tenant_id, email, name) VALUES ($1, $2, $3) RETURNING id', [tenantId, email, name]);
  return rows[0]!.id;
}

export async function createApiKey(db: Queryable, tenantId: string, role: 'staff' | 'customer' = 'staff', customerId: number | null = null): Promise<string> {
  const key = `sk_test_${randomBytes(8).toString('hex')}`;
  await db.query('INSERT INTO api_keys (key, tenant_id, role, customer_id) VALUES ($1, $2, $3, $4)', [key, tenantId, role, customerId]);
  return key;
}

export async function createProduct(db: Queryable, tenantId: string, sku: string, opts: { price?: number; currency?: string; onHand?: number } = {}) {
  await db.query('INSERT INTO products (tenant_id, sku, name) VALUES ($1, $2, $3)', [tenantId, sku, `Product ${sku}`]);
  await db.query('INSERT INTO prices (tenant_id, sku, currency, amount_minor) VALUES ($1, $2, $3, $4)', [tenantId, sku, opts.currency ?? 'USD', opts.price ?? 1000]);
  if (opts.onHand !== undefined) await db.query('INSERT INTO stock (tenant_id, sku, on_hand) VALUES ($1, $2, $3)', [tenantId, sku, opts.onHand]);
}

export async function insertOrderRow(
  db: Queryable,
  tenantId: string,
  customerId: number,
  opts: { total?: number; currency?: string; createdAt?: Date | string; status?: string } = {},
): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO orders (tenant_id, customer_id, currency, total_minor, status, created_at)
     VALUES ($1, $2, $3, $4, $5, coalesce($6::timestamptz, now())) RETURNING id`,
    [tenantId, customerId, opts.currency ?? 'USD', opts.total ?? 1000, opts.status ?? 'pending', opts.createdAt ?? null],
  );
  return rows[0]!.id;
}
