import type { Queryable } from '../lib/db.ts';

export interface DailySales {
  day: string; // YYYY-MM-DD
  orders: number;
  byCurrency: Record<string, number>; // minor units
}

/** Sales for one calendar day (UTC). Cancelled orders are excluded. */
export async function dailySales(db: Queryable, tenantId: string, day: string): Promise<DailySales> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`bad day ${day}`);
  const from = new Date(`${day}T00:00:00Z`);
  const to = new Date(from.getTime() + 24 * 3600 * 1000);
  const { rows } = await db.query<{ currency: string; n: number; total: number }>(
    `SELECT currency, count(*)::int AS n, coalesce(sum(total_minor), 0)::bigint AS total
       FROM orders
      WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND status <> 'cancelled'
      GROUP BY currency`,
    [tenantId, from, to],
  );
  return {
    day,
    orders: rows.reduce((s, r) => s + r.n, 0),
    byCurrency: Object.fromEntries(rows.map((r) => [r.currency, Number(r.total)])),
  };
}
