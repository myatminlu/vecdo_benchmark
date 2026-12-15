import type { FastifyInstance } from 'fastify';
import type { Pool } from '../lib/db.ts';
import { requireStaff } from '../lib/auth.ts';
import { badRequest, notFound } from '../lib/errors.ts';
import { getPrice, setPrice } from './pricing.ts';
import { getOnHand, setOnHand } from './stock.ts';

export function catalogRoutes(app: FastifyInstance, pool: Pool) {
  app.get<{ Params: { sku: string }; Querystring: { currency?: string } }>('/products/:sku/price', async (req) => {
    const currency = (req.query.currency ?? 'USD').toUpperCase();
    const amountMinor = await getPrice(pool, req.params.sku, currency);
    if (amountMinor === null) throw notFound('no price for this sku/currency');
    return { sku: req.params.sku, currency, amountMinor };
  });

  app.put<{ Params: { sku: string }; Body: { currency: string; amountMinor: number } }>('/products/:sku/price', async (req) => {
    requireStaff(req);
    const { currency, amountMinor } = req.body ?? ({} as never);
    if (!Number.isInteger(amountMinor) || amountMinor < 0) throw badRequest('amountMinor must be a non-negative integer');
    await setPrice(pool, req.params.sku, currency.toUpperCase(), amountMinor);
    return { ok: true };
  });

  app.get<{ Params: { sku: string } }>('/products/:sku/stock', async (req) => {
    const onHand = await getOnHand(pool, req.auth.tenantId, req.params.sku);
    if (onHand === null) throw notFound();
    return { sku: req.params.sku, onHand };
  });

  app.put<{ Params: { sku: string }; Body: { onHand: number } }>('/products/:sku/stock', async (req) => {
    requireStaff(req);
    if (!Number.isInteger(req.body?.onHand) || req.body.onHand < 0) throw badRequest('onHand must be a non-negative integer');
    await setOnHand(pool, req.auth.tenantId, req.params.sku, req.body.onHand);
    return { ok: true };
  });
}
