import type { Pool } from '../lib/db.ts';
import { notFound } from '../lib/errors.ts';
import { getOrder, setOrderStatus } from '../orders/repo.ts';
import type { ShippingClient, ShipmentRequest } from './client.ts';

export async function shipOrder(
  pool: Pool,
  client: ShippingClient,
  tenantId: string,
  orderId: number,
  address: ShipmentRequest['address'],
): Promise<{ shipmentId: string; trackingNumber: string }> {
  const order = await getOrder(pool, tenantId, orderId);
  if (!order) throw notFound('order not found');
  const shipment = await client.createShipment({ tenantId, orderId, address, parcels: [{ weightGrams: 1000 }] });
  await pool.query('INSERT INTO shipments (tenant_id, order_id, provider_shipment_id) VALUES ($1, $2, $3)', [tenantId, orderId, shipment.id]);
  await setOrderStatus(pool, tenantId, orderId, 'shipped');
  return { shipmentId: shipment.id, trackingNumber: shipment.trackingNumber };
}
