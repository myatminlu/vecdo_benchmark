import type { Queryable } from '../lib/db.ts';

export interface Customer {
  id: number;
  tenantId: string;
  email: string;
  name: string;
}

const COLS = 'id, tenant_id AS "tenantId", email, name';

export async function getCustomer(db: Queryable, tenantId: string, id: number): Promise<Customer | null> {
  const { rows } = await db.query<Customer>(`SELECT ${COLS} FROM customers WHERE tenant_id = $1 AND id = $2`, [tenantId, id]);
  return rows[0] ?? null;
}

export async function getCustomersByIds(db: Queryable, tenantId: string, ids: number[]): Promise<Map<number, Customer>> {
  if (ids.length === 0) return new Map();
  const { rows } = await db.query<Customer>(`SELECT ${COLS} FROM customers WHERE tenant_id = $1 AND id = ANY($2::bigint[])`, [tenantId, ids]);
  return new Map(rows.map((c) => [c.id, c]));
}
