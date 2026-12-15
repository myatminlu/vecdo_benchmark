import type { Redis } from './redis.ts';

export interface Job<T = unknown> {
  id: string;
  type: string;
  tenantId: string;
  payload: T;
  enqueuedAt: string;
}

export const JOBS_KEY = 'jobs:pending';
export const EVENTS_KEY = 'events:outbound';

/** Pushes a job for the worker fleet. FIFO: LPUSH here, RPOP in the worker. */
export async function enqueue(redis: Redis, job: Omit<Job, 'id' | 'enqueuedAt'>, key = JOBS_KEY): Promise<Job> {
  const full: Job = { ...job, id: crypto.randomUUID(), enqueuedAt: new Date().toISOString() };
  await redis.lpush(key, JSON.stringify(full));
  return full;
}

/** Pops up to `max` jobs in FIFO order. */
export async function takeBatch(redis: Redis, max: number, key = JOBS_KEY): Promise<Job[]> {
  const raw = (await redis.rpop(key, max)) ?? [];
  return raw.map((r) => JSON.parse(r) as Job);
}

/** Publishes a domain event for downstream consumers (search indexer, email, analytics). */
export async function publishEvent(redis: Redis, type: string, tenantId: string, payload: unknown): Promise<void> {
  await enqueue(redis, { type, tenantId, payload }, EVENTS_KEY);
}
