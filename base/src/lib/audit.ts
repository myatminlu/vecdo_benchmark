import type { Pool } from './db.ts';

/**
 * Writes an audit record. Deliberately uses the pool, not the caller's transaction:
 * audit rows must survive when the business transaction rolls back.
 */
export async function audit(pool: Pool, tenantId: string, action: string, detail: Record<string, unknown> = {}): Promise<void> {
  await pool.query('INSERT INTO audit_log (tenant_id, action, detail) VALUES ($1, $2, $3)', [tenantId, action, JSON.stringify(detail)]);
}
