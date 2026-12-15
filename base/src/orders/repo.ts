import type { Queryable } from '../lib/db.ts';

export interface Order {
  id: number;
  tenantId: string;
  customerId: number;
  status: string;
  currency: string;
  totalMinor: number;
  createdAt: Date;
}

export interface OrderItem {
  id: number;
  orderId: number;
  sku: string;
  qty: number;
  unitPriceMinor: number;
}

export const ORDER_COLS =
  'id, tenant_id AS "tenantId", customer_id AS "customerId", status, currency, total_minor AS "totalMinor", created_at AS "createdAt"';
const ITEM_COLS = 'id, order_id AS "orderId", sku, qty, unit_price_minor AS "unitPriceMinor"';

export async function getOrder(db: Queryable, tenantId: string, id: number): Promise<Order | null> {
  const { rows } = await db.query<Order>(`SELECT ${ORDER_COLS} FROM orders WHERE tenant_id = $1 AND id = $2`, [tenantId, id]);
  return rows[0] ?? null;
}

export interface ListOrdersOptions {
  limit: number;
  offset: number;
  customerId?: number;
}

export async function listOrders(db: Queryable, tenantId: string, opts: ListOrdersOptions): Promise<Order[]> {
  const params: unknown[] = [tenantId];
  let where = 'tenant_id = $1';
  if (opts.customerId !== undefined) {
    params.push(opts.customerId);
    where += ` AND customer_id = $${params.length}`;
  }
  params.push(opts.limit, opts.offset);
  const { rows } = await db.query<Order>(
    `SELECT ${ORDER_COLS} FROM orders WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return rows;
}

export async function itemsForOrder(db: Queryable, orderId: number): Promise<OrderItem[]> {
  const { rows } = await db.query<OrderItem>(`SELECT ${ITEM_COLS} FROM order_items WHERE order_id = $1 ORDER BY id`, [orderId]);
  return rows;
}

export async function itemsForOrders(db: Queryable, orderIds: number[]): Promise<Map<number, OrderItem[]>> {
  const out = new Map<number, OrderItem[]>(orderIds.map((id) => [id, []]));
  if (orderIds.length === 0) return out;
  const { rows } = await db.query<OrderItem>(`SELECT ${ITEM_COLS} FROM order_items WHERE order_id = ANY($1::bigint[]) ORDER BY id`, [orderIds]);
  for (const item of rows) out.get(item.orderId)?.push(item);
  return out;
}

export async function setOrderStatus(db: Queryable, tenantId: string, id: number, status: string): Promise<void> {
  await db.query('UPDATE orders SET status = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, id, status]);
}
