import pg from 'pg';

export type Pool = pg.Pool;
export type PoolClient = pg.PoolClient;
export type Queryable = Pick<pg.Pool, 'query'> | pg.PoolClient;

// bigint columns come back as strings by default; all our money/id values fit in a JS number.
pg.types.setTypeParser(20, (v) => Number(v));

export interface PoolStats {
  queries: number;
}

const stats = new WeakMap<pg.Pool, PoolStats>();

export function createPool(connectionString: string, opts: pg.PoolConfig = {}): pg.Pool {
  const pool = new pg.Pool({ connectionString, max: 10, ...opts });
  const s: PoolStats = { queries: 0 };
  stats.set(pool, s);
  // Count every statement, whether it is sent through pool.query or a checked-out client.
  pool.on('connect', (client) => {
    const original = client.query.bind(client) as (...args: unknown[]) => unknown;
    (client as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]) => {
      s.queries += 1;
      return original(...args);
    };
  });
  return pool;
}

export function poolStats(pool: pg.Pool): PoolStats {
  const s = stats.get(pool);
  if (!s) throw new Error('pool was not created with createPool');
  return s;
}

export async function withTransaction<T>(pool: pg.Pool, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
