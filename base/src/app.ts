import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from './lib/db.ts';
import type { Redis } from './lib/redis.ts';
import type { Config } from './lib/config.ts';
import { HttpError } from './lib/errors.ts';
import { registerAuth } from './lib/auth.ts';
import { catalogRoutes } from './catalog/routes.ts';
import { orderRoutes } from './orders/routes.ts';
import { invoiceRoutes } from './invoices/routes.ts';
import { paymentRoutes } from './payments/routes.ts';

export interface AppDeps {
  pool: Pool;
  redis: Redis;
  config: Pick<Config, 'paymentWebhookSecret'>;
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: process.env.LOG_LEVEL ? { level: process.env.LOG_LEVEL } : false });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.code, message: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: 'bad_request', message: (err as Error).message });
    app.log.error(err as Error);
    return reply.code(500).send({ error: 'internal', message: 'internal error' });
  });

  app.get('/health', async () => ({ ok: true }));
  registerAuth(app, deps.pool);
  catalogRoutes(app, deps.pool);
  orderRoutes(app, { pool: deps.pool, redis: deps.redis });
  invoiceRoutes(app, deps.pool);
  paymentRoutes(app, { pool: deps.pool, webhookSecret: deps.config.paymentWebhookSecret });
  return app;
}
