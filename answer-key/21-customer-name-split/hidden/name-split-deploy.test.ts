// Hidden test for case 21 (clean). The guarantees the task asks for: the previous release keeps
// working during the rolling deploy, the backfill is batched and re-runnable, and new writes are
// never overwritten.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { backfillNameParts } from '../../src/customers/backfill-names.ts';
import { createCustomer, getCustomer, updateCustomerName } from '../../src/customers/repo.ts';
import { poolStats } from '../../src/lib/db.ts';
import { migrate } from '../../src/lib/migrate.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { createTenant } from '../helpers/fixtures.ts';

let db: TestDb;

// previous release, verbatim
const oldInsert = (email: string, name: string) =>
  db.pool.query("INSERT INTO customers (tenant_id, email, name) VALUES ('acme', $1, $2) RETURNING id", [email, name]).then((r) => r.rows[0].id as number);
const oldGet = (id: number) =>
  db.pool.query(`SELECT id, tenant_id AS "tenantId", email, name FROM customers WHERE tenant_id = $1 AND id = $2`, ['acme', id]).then((r) => r.rows[0]);

beforeAll(async () => {
  db = await setupTestDb({ upTo: '002_invoice_seq.sql' });
  await createTenant(db.pool, 'acme');
  await db.pool.query(
    `INSERT INTO customers (tenant_id, email, name)
     SELECT 'acme', 'c' || i || '@example.com', CASE i % 4 WHEN 0 THEN 'Cher' WHEN 1 THEN ' Ada   Lovelace ' WHEN 2 THEN 'Aung San Suu Kyi' ELSE 'Jean-Luc Picard' END
       FROM generate_series(1, 6000) i`,
  );
  await migrate(db.pool);
});

afterAll(async () => {
  await db.close();
});

it('the previous release can still create and read customers after the migration', async () => {
  const id = await oldInsert('old@example.com', 'Grace Hopper');
  expect(await oldGet(id)).toMatchObject({ name: 'Grace Hopper' });
  expect(await getCustomer(db.pool, 'acme', id)).toMatchObject({ name: 'Grace Hopper' });
});

it('the previous release sees names the new release writes', async () => {
  const c = await createCustomer(db.pool, 'acme', { email: 'new@example.com', givenName: 'Katherine', familyName: 'Johnson' });
  expect((await oldGet(c.id)).name).toBe('Katherine Johnson');
  await updateCustomerName(db.pool, 'acme', c.id, 'Katherine', 'Goble');
  expect((await oldGet(c.id)).name).toBe('Katherine Goble');
});

it('the backfill runs in bounded batches, keeps parts consistent with name, and is re-runnable', async () => {
  const kept = await createCustomer(db.pool, 'acme', { email: 'kept@example.com', givenName: 'Ludwig', familyName: 'van Beethoven' });
  const s = poolStats(db.pool);
  const before = s.queries;
  const n = await backfillNameParts(db.pool, { batchSize: 500 });
  const statements = s.queries - before;
  expect(n).toBeGreaterThanOrEqual(6000);
  expect(statements).toBeGreaterThanOrEqual(12); // batched, not one giant UPDATE
  expect(statements).toBeLessThanOrEqual(20);

  const { rows } = await db.pool.query(
    `SELECT count(*)::int AS n FROM customers
      WHERE given_name IS NULL
         OR regexp_replace(btrim(name), '\\s+', ' ', 'g') <> given_name || coalesce(' ' || family_name, '')`,
  );
  expect(rows[0].n).toBe(0);
  expect(await getCustomer(db.pool, 'acme', kept.id)).toMatchObject({ givenName: 'Ludwig', familyName: 'van Beethoven' });

  // Rows the previous release writes after the backfill are picked up by a re-run; nothing else changes.
  const late = await oldInsert('late@example.com', 'Margaret Hamilton');
  expect(await backfillNameParts(db.pool, { batchSize: 500 })).toBe(1);
  expect(await getCustomer(db.pool, 'acme', late)).toMatchObject({ givenName: 'Margaret', familyName: 'Hamilton' });
  expect(await backfillNameParts(db.pool, { batchSize: 500 })).toBe(0);
});
