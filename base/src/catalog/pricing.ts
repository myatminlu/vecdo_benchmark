import type { Queryable } from '../lib/db.ts';
import { currentTenant } from '../lib/context.ts';

/** Current list price for a SKU in the current tenant, in minor units. */
export async function getPrice(db: Queryable, sku: string, currency: string): Promise<number | null> {
  const tenantId = currentTenant();
  const { rows } = await db.query<{ amount_minor: number }>(
    'SELECT amount_minor FROM prices WHERE tenant_id = $1 AND sku = $2 AND currency = $3',
    [tenantId, sku, currency],
  );
  return rows[0]?.amount_minor ?? null;
}

export async function setPrice(db: Queryable, sku: string, currency: string, amountMinor: number): Promise<void> {
  const tenantId = currentTenant();
  await db.query(
    `INSERT INTO prices (tenant_id, sku, currency, amount_minor) VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, sku, currency) DO UPDATE SET amount_minor = EXCLUDED.amount_minor, updated_at = now()`,
    [tenantId, sku, currency, amountMinor],
  );
}
