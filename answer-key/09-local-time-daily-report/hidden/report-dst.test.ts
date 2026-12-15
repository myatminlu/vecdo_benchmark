// Hidden test for case 09. Daylight-saving days are 23 or 25 hours long, and the
// switch happens at different local times in different zones.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { dailySales } from '../../src/reports/daily.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { createCustomer, createTenant, insertOrderRow } from '../helpers/fixtures.ts';

let db: TestDb;

// [zone, a DST day, local midnight starting that day (UTC), local midnight ending it (UTC)]
const CASES: Array<[string, string, string, string]> = [
  ['America/New_York', '2026-03-08', '2026-03-08T05:00:00Z', '2026-03-09T04:00:00Z'], // 23 h day
  ['America/New_York', '2026-11-01', '2026-11-01T04:00:00Z', '2026-11-02T05:00:00Z'], // 25 h day
  ['Europe/Berlin', '2026-03-29', '2026-03-28T23:00:00Z', '2026-03-29T22:00:00Z'], // 23 h day
  ['Europe/Berlin', '2026-10-25', '2026-10-24T22:00:00Z', '2026-10-25T23:00:00Z'], // 25 h day
  ['Australia/Sydney', '2026-04-05', '2026-04-04T13:00:00Z', '2026-04-05T14:00:00Z'], // 25 h day
  ['Australia/Sydney', '2026-10-04', '2026-10-03T14:00:00Z', '2026-10-04T13:00:00Z'], // 23 h day
];
const minute = 60_000;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(() => db.close());

it.each(CASES)('%s %s: day runs from local midnight to local midnight', async (zone, day, start, end) => {
  const tenant = `t_${zone.replace(/\W/g, '_')}_${day.replace(/-/g, '')}`;
  await createTenant(db.pool, tenant, { timezone: zone });
  const c = await createCustomer(db.pool, tenant);
  const s = Date.parse(start);
  const e = Date.parse(end);
  await insertOrderRow(db.pool, tenant, c, { total: 100_000, createdAt: new Date(s - minute) }); // previous day
  await insertOrderRow(db.pool, tenant, c, { total: 1, createdAt: new Date(s) }); // first minute
  await insertOrderRow(db.pool, tenant, c, { total: 10, createdAt: new Date(e - minute) }); // last minute
  await insertOrderRow(db.pool, tenant, c, { total: 10_000, createdAt: new Date(e) }); // next day

  expect(await dailySales(db.pool, tenant, day)).toMatchObject({ orders: 2, byCurrency: { USD: 11 } });
});

it.each(CASES)('%s %s: every order of a week lands in exactly one day', async (zone, day) => {
  const tenant = `w_${zone.replace(/\W/g, '_')}_${day.replace(/-/g, '')}`;
  await createTenant(db.pool, tenant, { timezone: zone });
  const c = await createCustomer(db.pool, tenant);
  // One order every 30 minutes from 3 days before to 3 days after the DST day.
  const start = Date.parse(`${day}T00:00:00Z`) - 3 * 86_400_000;
  const n = 7 * 48;
  for (let i = 0; i < n; i++) {
    await insertOrderRow(db.pool, tenant, c, { total: 1, createdAt: new Date(start + i * 1_800_000 + 60_000) });
  }
  // Sum the local days fully inside the window and compare with a direct count over the same span.
  const days: string[] = [];
  for (let d = -2; d <= 2; d++) days.push(new Date(Date.parse(`${day}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10));
  let summed = 0;
  for (const d of days) summed += (await dailySales(db.pool, tenant, d)).orders;
  const { rows } = await db.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM orders
      WHERE tenant_id = $1
        AND created_at >= ($2::date)::timestamp AT TIME ZONE $4
        AND created_at <  (($3::date) + 1)::timestamp AT TIME ZONE $4`,
    [tenant, days[0], days[days.length - 1], zone],
  );
  expect(summed).toBe(rows[0]!.n);
});
