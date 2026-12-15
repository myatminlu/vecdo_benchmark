import type { Queryable } from '../lib/db.ts';

export async function getOnHand(db: Queryable, tenantId: string, sku: string): Promise<number | null> {
  const { rows } = await db.query<{ on_hand: number }>('SELECT on_hand FROM stock WHERE tenant_id = $1 AND sku = $2', [tenantId, sku]);
  return rows[0]?.on_hand ?? null;
}

export async function setOnHand(db: Queryable, tenantId: string, sku: string, onHand: number): Promise<void> {
  await db.query(
    `INSERT INTO stock (tenant_id, sku, on_hand) VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, sku) DO UPDATE SET on_hand = EXCLUDED.on_hand`,
    [tenantId, sku, onHand],
  );
}
