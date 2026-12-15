// Hidden test for case 16 (clean). Checks the guarantees the task asked for under failure:
// no lost events, no phantom events, invoicing works while Redis is down, stable ids for dedupe.
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createInvoiceForOrder } from '../../src/invoices/service.ts';
import { relayOutbox } from '../../src/lib/outbox.ts';
import { EVENTS_KEY, takeBatch, type Job } from '../../src/lib/queue.ts';
import type { Redis } from '../../src/lib/redis.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createCustomer, createTenant, insertOrderRow } from '../helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let customerId: number;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  await createTenant(db.pool, 'acme');
  customerId = await createCustomer(db.pool, 'acme');
});

afterAll(async () => {
  await r.close();
  await db.close();
});

beforeEach(async () => {
  await relayAll(r.redis);
  await r.redis.del(EVENTS_KEY);
});

async function orderWithItem(total = 1000) {
  const id = await insertOrderRow(db.pool, 'acme', customerId, { total });
  await db.pool.query('INSERT INTO order_items (order_id, tenant_id, sku, qty, unit_price_minor) VALUES ($1, $2, $3, 1, $4)', [id, 'acme', 'MUG', total]);
  return id;
}

async function relayAll(redis: Redis) {
  while ((await relayOutbox(db.pool, redis)) > 0);
}

async function drain(): Promise<Job[]> {
  const out: Job[] = [];
  for (;;) {
    const b = await takeBatch(r.redis, 500, EVENTS_KEY);
    if (b.length === 0) return out;
    out.push(...b);
  }
}

const issued = (events: Job[]) => events.filter((e) => e.type === 'invoice.issued').map((e) => (e.payload as { invoiceId: number }).invoiceId);

/** A Redis whose writes fail, as during an outage. */
function downRedis(): Redis {
  return new Proxy(r.redis, {
    get(target, prop, recv) {
      if (prop === 'lpush' || prop === 'rpush' || prop === 'multi' || prop === 'pipeline' || prop === 'xadd' || prop === 'publish') {
        return () => {
          throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
        };
      }
      const v = Reflect.get(target, prop, recv);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

it('invoicing works while Redis is down, and the events arrive after it recovers', async () => {
  const ids: number[] = [];
  for (let i = 0; i < 5; i += 1) ids.push((await createInvoiceForOrder(db.pool, 'acme', await orderWithItem())).invoice.id);
  await expect(relayOutbox(db.pool, downRedis())).rejects.toThrow();
  expect(await drain()).toEqual([]);
  await relayAll(r.redis);
  expect(issued(await drain()).sort((a, b) => a - b)).toEqual(ids);
});

it('a rolled-back invoice produces no event', async () => {
  const orderId = await orderWithItem();
  // Fail the transaction after the outbox row is written: break the line insert.
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`CREATE OR REPLACE FUNCTION fail_lines() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'disk full'; END $$`);
    await client.query('CREATE TRIGGER fail_lines BEFORE INSERT ON invoice_lines FOR EACH ROW EXECUTE FUNCTION fail_lines()');
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  try {
    await expect(createInvoiceForOrder(db.pool, 'acme', orderId)).rejects.toThrow();
  } finally {
    await db.pool.query('DROP TRIGGER fail_lines ON invoice_lines');
  }
  await relayAll(r.redis);
  expect(issued(await drain())).toEqual([]);
});

it('concurrent relays deliver every event exactly once when nothing fails', async () => {
  const ids: number[] = [];
  await Promise.all(
    Array.from({ length: 40 }, async () => {
      ids.push((await createInvoiceForOrder(db.pool, 'acme', await orderWithItem())).invoice.id);
    }),
  );
  const relayPool = db.extraPool(10); // closed by db.close()
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while ((await relayOutbox(relayPool, r.redis, 3)) > 0);
    }),
  );
  const events = await drain();
  const got = issued(events);
  expect(got.sort((a, b) => a - b)).toEqual(ids.sort((a, b) => a - b));
  expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
});

it('a redelivered event keeps its id, so consumers can drop it', async () => {
  const { invoice } = await createInvoiceForOrder(db.pool, 'acme', await orderWithItem());
  // Relay pushes, then the commit is lost (process killed): simulate by un-marking the row.
  await relayAll(r.redis);
  const first = (await drain()).find((e) => (e.payload as { invoiceId: number }).invoiceId === invoice.id)!;
  await db.pool.query("UPDATE event_outbox SET published_at = NULL WHERE payload->>'invoiceId' = $1", [String(invoice.id)]);
  await relayAll(r.redis);
  const again = (await drain()).find((e) => (e.payload as { invoiceId: number }).invoiceId === invoice.id)!;
  expect(again.id).toBe(first.id);
});
