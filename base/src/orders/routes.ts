import type { FastifyInstance } from 'fastify';
import { badRequest, notFound } from '../lib/errors.ts';
import { createOrder, type CreateOrderInput, type OrderDeps } from './service.ts';
import { getOrder, itemsForOrder, listOrders } from './repo.ts';

export function orderRoutes(app: FastifyInstance, deps: OrderDeps) {
  app.post<{ Body: CreateOrderInput }>('/orders', async (req, reply) => {
    const body = req.body;
    if (!body || !Array.isArray(body.items)) throw badRequest('items required');
    const customerId = req.auth.role === 'customer' ? req.auth.customerId! : body.customerId;
    const order = await createOrder(deps, req.auth.tenantId, { ...body, customerId });
    return reply.code(201).send(order);
  });

  app.get<{ Querystring: { limit?: string; offset?: string } }>('/orders', async (req) => {
    const limit = Math.min(Math.max(Number(req.query.limit ?? 50) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset ?? 0) || 0, 0);
    const customerId = req.auth.role === 'customer' ? req.auth.customerId! : undefined;
    const orders = await listOrders(deps.pool, req.auth.tenantId, { limit, offset, customerId });
    return { orders, nextOffset: orders.length === limit ? offset + limit : null };
  });

  app.get<{ Params: { id: string } }>('/orders/:id', async (req) => {
    const order = await getOrder(deps.pool, req.auth.tenantId, Number(req.params.id));
    if (!order || (req.auth.role === 'customer' && order.customerId !== req.auth.customerId)) throw notFound();
    return { ...order, items: await itemsForOrder(deps.pool, order.id) };
  });
}
