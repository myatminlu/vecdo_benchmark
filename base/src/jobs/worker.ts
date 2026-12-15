import type { Pool } from '../lib/db.ts';
import type { Redis } from '../lib/redis.ts';
import { takeBatch, type Job } from '../lib/queue.ts';
import { handleJob } from './handlers.ts';

export interface WorkerDeps {
  pool: Pool;
  redis: Redis;
  log?: (msg: string, extra?: unknown) => void;
}

export interface BatchResult {
  ok: number;
  failed: Array<{ job: Job; error: string }>;
}

/** Processes jobs in the order they were enqueued. */
export async function processBatch(deps: WorkerDeps, jobs: Job[]): Promise<BatchResult> {
  const result: BatchResult = { ok: 0, failed: [] };
  for (const job of jobs) {
    try {
      await handleJob(deps.pool, job);
      result.ok += 1;
    } catch (err) {
      result.failed.push({ job, error: (err as Error).message });
      deps.log?.('job failed', { id: job.id, type: job.type, err: (err as Error).message });
    }
  }
  return result;
}

export async function runWorker(deps: WorkerDeps, signal: AbortSignal, batchSize = 100): Promise<void> {
  while (!signal.aborted) {
    const jobs = await takeBatch(deps.redis, batchSize);
    if (jobs.length === 0) {
      await new Promise((r) => setTimeout(r, 250));
      continue;
    }
    await processBatch(deps, jobs);
  }
}
