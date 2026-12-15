import type { FastifyInstance } from 'fastify';
import type { Pool } from '../lib/db.ts';
import { requireStaff } from '../lib/auth.ts';
import { notFound } from '../lib/errors.ts';
import { createInvoiceForOrder } from './service.ts';
import { getInvoice, getInvoiceLines } from './repo.ts';

export function invoiceRoutes(app: FastifyInstance, pool: Pool) {
  app.post<{ Params: { id: string }; Body: { discountBp?: number } }>('/orders/:id/invoice', async (req, reply) => {
    requireStaff(req);
    const result = await createInvoiceForOrder(pool, req.auth.tenantId, Number(req.params.id), { discountBp: req.body?.discountBp });
    return reply.code(201).send(result);
  });

  app.get<{ Params: { id: string } }>('/invoices/:id', async (req) => {
    requireStaff(req);
    const invoice = await getInvoice(pool, req.auth.tenantId, Number(req.params.id));
    if (!invoice) throw notFound();
    return { invoice, lines: await getInvoiceLines(pool, invoice.id) };
  });
}
