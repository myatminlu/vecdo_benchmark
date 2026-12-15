import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from './db.ts';
import { HttpError } from './errors.ts';
import { runWithContext } from './context.ts';

export interface Auth {
  tenantId: string;
  role: 'staff' | 'customer';
  /** Set when role === 'customer': the customer this key belongs to. */
  customerId: number | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: Auth;
  }
}

/**
 * Resolves the API key into a tenant + role and runs the rest of the request
 * inside the tenant context, so services can call currentTenant().
 */
export function registerAuth(app: FastifyInstance, pool: Pool, publicPrefixes: string[] = ['/webhooks/', '/health']) {
  app.decorateRequest('auth', null as unknown as Auth);

  app.addHook('preValidation', async (req: FastifyRequest) => {
    if (publicPrefixes.some((p) => req.url.startsWith(p))) return;
    const key = req.headers['x-api-key'];
    if (typeof key !== 'string' || key.length === 0) throw new HttpError(401, 'missing api key', 'unauthorized');
    const { rows } = await pool.query<{ tenant_id: string; role: 'staff' | 'customer'; customer_id: number | null }>(
      'SELECT tenant_id, role, customer_id FROM api_keys WHERE key = $1',
      [key],
    );
    const row = rows[0];
    if (!row) throw new HttpError(401, 'invalid api key', 'unauthorized');
    req.auth = { tenantId: row.tenant_id, role: row.role, customerId: row.customer_id };
  });

  app.addHook('preHandler', (req, _reply, done) => {
    if (!req.auth) return done();
    runWithContext({ tenantId: req.auth.tenantId, requestId: String(req.id) }, done);
  });
}

export function requireStaff(req: FastifyRequest): void {
  if (req.auth.role !== 'staff') throw new HttpError(403, 'staff only', 'forbidden');
}
