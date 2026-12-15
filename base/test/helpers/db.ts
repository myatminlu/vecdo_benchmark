import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { createPool, type Pool } from '../../src/lib/db.ts';
import { migrate } from '../../src/lib/migrate.ts';

export const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/shopcore';

export interface TestDb {
  pool: Pool;
  schema: string;
  /** Opens another pool on the same schema (e.g. a second app instance). */
  extraPool(max?: number): Pool;
  close(): Promise<void>;
}

/** Fresh schema per test file, fully migrated. */
export async function setupTestDb(opts: { max?: number; upTo?: string } = {}): Promise<TestDb> {
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: DATABASE_URL });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.end();

  const pools: Pool[] = [];
  const make = (max = 10) => {
    const p = createPool(DATABASE_URL, { max, options: `-c search_path=${schema}` });
    pools.push(p);
    return p;
  };
  const pool = make(opts.max ?? 10);
  await migrate(pool, { upTo: opts.upTo });

  return {
    pool,
    schema,
    extraPool: make,
    async close() {
      await Promise.all(pools.map((p) => p.end()));
      const c = new pg.Client({ connectionString: DATABASE_URL });
      await c.connect();
      await c.query(`DROP SCHEMA ${schema} CASCADE`);
      await c.end();
    },
  };
}
