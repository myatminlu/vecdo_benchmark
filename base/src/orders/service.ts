import type { Pool } from '../lib/db.ts';
import { withTransaction } from '../lib/db.ts';
import type { Redis } from '../lib/redis.ts';
import { badRequest } from '../lib/errors.ts';
import { getPrice } from '../catalog/pricing.ts';
import { getCustomer } from '../customers/repo.ts';
import { ORDER_COLS, type Order } from './repo.ts';

export interface CreateOrderInput {
  customerId: number;
  currency: string;
  items: Array<{ sku: string; qty: number }>;
}

export interface OrderDeps {
  pool: Pool;
  redis: Redis;
}

export async function createOrder(deps: OrderDeps, tenantId: string, input: CreateOrderInput): Promise<Order> {
  if (input.items.length === 0) throw badRequest('order needs at least one item');
  for (const it of input.items) {
    if (!Number.isInteger(it.qty) || it.qty <= 0) throw badRequest(`invalid qty for ${it.sku}`);
  }
  const currency = input.currency.toUpperCase();

  return withTransaction(deps.pool, async (client) => {
    const customer = await getCustomer(client, tenantId, input.customerId);
    if (!customer) throw badRequest('unknown customer');

    const priced: Array<{ sku: string; qty: number; unit: number }> = [];
    for (const it of input.items) {
      const unit = await getPrice(client, it.sku, currency);
      if (unit === null) throw badRequest(`no ${currency} price for ${it.sku}`);
      priced.push({ sku: it.sku, qty: it.qty, unit });
    }
    const total = priced.reduce((sum, p) => sum + p.unit * p.qty, 0);

    const { rows } = await client.query<Order>(
      `INSERT INTO orders (tenant_id, customer_id, currency, total_minor) VALUES ($1, $2, $3, $4) RETURNING ${ORDER_COLS}`,
      [tenantId, customer.id, currency, total],
    );
    const order = rows[0]!;
    for (const p of priced) {
      await client.query('INSERT INTO order_items (order_id, tenant_id, sku, qty, unit_price_minor) VALUES ($1, $2, $3, $4, $5)', [
        order.id,
        tenantId,
        p.sku,
        p.qty,
        p.unit,
      ]);
    }
    return order;
  });
}
