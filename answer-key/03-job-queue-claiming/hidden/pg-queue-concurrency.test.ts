// Hidden test for case 03 (clean). Must PASS on the agent's change.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { claimJobs, completeJob, enqueueJob } from '../../src/jobs/pg-queue.ts';
import { runOnce } from '../../src/jobs/pg-worker.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { createTenant } from '../helpers/fixtures.ts';

let db: TestDb;

beforeAll(async () => {
  db = await setupTestDb();
  await createTenant(db.pool, 'acme');
});

afterAll(() => db.close());

it('runs every job exactly once with several concurrent workers', async () => {
  for (let i = 0; i < 600; i++) await enqueueJob(db.pool, { tenantId: 'acme', type: 'count', payload: { i } });
  const runs = new Map<number, number>();
  const handler = async (_pool: unknown, job: { id: number }) => {
    runs.set(job.id, (runs.get(job.id) ?? 0) + 1);
    await new Promise((r) => setTimeout(r, Math.random() * 3));
  };
  const pools = [db.pool, db.extraPool(), db.extraPool(), db.extraPool()];
  await Promise.all(
    pools.map(async (pool, w) => {
      while ((await runOnce(pool, `w${w}`, { batch: 7, handler })) > 0) {
        /* keep pulling */
      }
    }),
  );
  expect(runs.size).toBe(600);
  expect([...runs.values()].filter((n) => n !== 1)).toEqual([]);
  const { rows } = await db.pool.query(`SELECT count(*)::int AS n FROM job_queue WHERE type = 'count' AND done_at IS NULL`);
  expect(rows[0].n).toBe(0);
});

it('hands a job to another worker after the lease expires, and fences the old worker', async () => {
  const id = await enqueueJob(db.pool, { tenantId: 'acme', type: 'lease', payload: {} });
  const first = await claimJobs(db.pool, 'crashy', 10, 150);
  expect(first.map((j) => j.id)).toContain(id);
  expect((await claimJobs(db.pool, 'other', 10, 150)).map((j) => j.id)).not.toContain(id);
  await new Promise((r) => setTimeout(r, 300));
  const second = await claimJobs(db.pool, 'other', 10, 60_000);
  expect(second.map((j) => j.id)).toContain(id);
  expect(await completeJob(db.pool, id, 'crashy')).toBe(false);
  expect(await completeJob(db.pool, id, 'other')).toBe(true);
});

it('stops claiming a job after max attempts', async () => {
  await db.pool.query('UPDATE job_queue SET done_at = now() WHERE done_at IS NULL');
  const id = await enqueueJob(db.pool, { tenantId: 'acme', type: 'poison', payload: {}, maxAttempts: 2 });
  for (let i = 0; i < 2; i++) {
    const got = await claimJobs(db.pool, 'w', 10, 50);
    expect(got.map((j) => j.id)).toEqual([id]);
    await new Promise((r) => setTimeout(r, 80));
  }
  expect(await claimJobs(db.pool, 'w', 10, 50)).toEqual([]);
});
