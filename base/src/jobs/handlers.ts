import type { Pool } from '../lib/db.ts';
import { withTransaction } from '../lib/db.ts';
import { audit } from '../lib/audit.ts';
import type { Job } from '../lib/queue.ts';

export interface SubscriptionChanged {
  customerId: number;
  plan: string;
  seats: number;
}
export interface SubscriptionCancelled {
  customerId: number;
}

export async function handleJob(pool: Pool, job: Job): Promise<void> {
  switch (job.type) {
    case 'subscription.changed': {
      const p = job.payload as SubscriptionChanged;
      await withTransaction(pool, async (client) => {
        await client.query(
          `INSERT INTO subscriptions (tenant_id, customer_id, plan, seats, status) VALUES ($1, $2, $3, $4, 'active')
           ON CONFLICT (tenant_id, customer_id) DO UPDATE SET plan = EXCLUDED.plan, seats = EXCLUDED.seats, status = 'active', updated_at = now()`,
          [job.tenantId, p.customerId, p.plan, p.seats],
        );
        await audit(pool, job.tenantId, 'subscription.changed', { jobId: job.id, ...p });
      });
      return;
    }
    case 'subscription.cancelled': {
      const p = job.payload as SubscriptionCancelled;
      await withTransaction(pool, async (client) => {
        await client.query(`UPDATE subscriptions SET status = 'cancelled', updated_at = now() WHERE tenant_id = $1 AND customer_id = $2`, [
          job.tenantId,
          p.customerId,
        ]);
        await audit(pool, job.tenantId, 'subscription.cancelled', { jobId: job.id, ...p });
      });
      return;
    }
    default:
      throw new Error(`unknown job type ${job.type}`);
  }
}
