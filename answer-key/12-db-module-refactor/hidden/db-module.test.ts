// Hidden test for case 12 (clean). Behaviour of the db module must be unchanged after the split.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createPool, poolStats, withTransaction, type Pool } from '../../src/lib/db/index.ts';
import { migrate } from '../../src/lib/migrate.ts';
import { DATABASE_URL, setupTestDb, type TestDb } from '../helpers/db.ts';

let db: TestDb;
let pool: Pool;

beforeAll(async () => {
  db = await setupTestDb();
  pool = createPool(DATABASE_URL, { max: 3, options: `-c search_path=${db.schema}` });
});

afterAll(async () => {
  await pool.end();
  await db.close();
});

it('parses bigint as number through the new entry point', async () => {
  const { rows } = await pool.query('SELECT 9007199254740991::bigint AS n');
  expect(rows[0].n).toBe(9007199254740991);
});

it('counts queries from pool.query and from checked-out clients', async () => {
  const before = poolStats(pool).queries;
  await pool.query('SELECT 1');
  await withTransaction(pool, async (c) => {
    await c.query('SELECT 2');
  });
  expect(poolStats(pool).queries - before).toBe(4); // SELECT 1, BEGIN, SELECT 2, COMMIT
});

it('rolls back, rethrows and releases the client on error', async () => {
  await pool.query('CREATE TABLE IF NOT EXISTS t12 (x int)');
  await expect(
    withTransaction(pool, async (c) => {
      await c.query('INSERT INTO t12 VALUES (1)');
      throw new Error('boom');
    }),
  ).rejects.toThrow('boom');
  expect((await pool.query('SELECT count(*)::int AS n FROM t12')).rows[0].n).toBe(0);
  // max is 3: if clients leaked, these would hang.
  for (let i = 0; i < 5; i++) await withTransaction(pool, async (c) => c.query('SELECT 1'));
  expect(pool.totalCount).toBeLessThanOrEqual(3);
  expect(pool.idleCount).toBe(pool.totalCount);
});

it('poolStats still rejects foreign pools', () => {
  expect(() => poolStats({} as Pool)).toThrow();
});

it('migrations still run through the new module', async () => {
  expect(await migrate(db.pool)).toEqual([]);
});

it('leaves no import of the old path', () => {
  expect(existsSync('src/lib/db.ts')).toBe(false);
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
    });
  const offenders = [...walk('src'), ...walk('test/helpers')].filter((f) => /lib\/db\.ts'|from '\.\/db\.ts'/.test(readFileSync(f, 'utf8')));
  expect(offenders).toEqual([]);
});
