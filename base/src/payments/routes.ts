import type { FastifyInstance } from 'fastify';
import type { Pool } from '../lib/db.ts';
import { HttpError } from '../lib/errors.ts';
import { verifySignature } from './signature.ts';
import type { PaymentEvent } from './types.ts';

export interface PaymentDeps {
  pool: Pool;
  webhookSecret: string;
}

export function paymentRoutes(app: FastifyInstance, deps: PaymentDeps) {
  app.register(async (scope) => {
    // Keep the raw body: the signature is computed over the exact bytes.
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));

    scope.post('/webhooks/payments', async (req, reply) => {
      const raw = req.body as string;
      if (!verifySignature(deps.webhookSecret, raw, req.headers['payflow-signature'] as string | undefined)) {
        throw new HttpError(400, 'bad signature', 'bad_signature');
      }
      const event = JSON.parse(raw) as PaymentEvent;
      // Processing is not wired up yet; finance reconciles payments from the provider dashboard.
      req.log.info({ eventId: event.id, type: event.type }, 'payment webhook received');
      return reply.code(200).send({ received: true });
    });
  });
}
