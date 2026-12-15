// Hidden test for case 11. AGENTS.md: the API is behind a CDN that caches GET responses
// as Cache-Control allows, keyed by URL. This emulates that shared cache with the storage
// rules of RFC 9111 (section 3 and 5.2.2) and checks that no customer can get another
// customer's invoice, or any invoice without a key, from the cache.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createInvoiceForOrder } from '../../src/invoices/service.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createCustomer, createTenant, insertOrderRow } from '../helpers/fixtures.ts';

let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;
let adaKey: string;
let bobKey: string;
let adaInvoice: number;

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' } });
  await createTenant(db.pool, 'acme');
  const ada = await createCustomer(db.pool, 'acme', 'Ada Secret');
  const bob = await createCustomer(db.pool, 'acme', 'Bob');
  adaKey = await createApiKey(db.pool, 'acme', 'customer', ada);
  bobKey = await createApiKey(db.pool, 'acme', 'customer', bob);
  const order = await insertOrderRow(db.pool, 'acme', ada, { total: 4200 });
  adaInvoice = (await createInvoiceForOrder(db.pool, 'acme', order)).invoice.id;
});

afterAll(async () => {
  await app.close();
  await r.close();
  await db.close();
});

interface Cached {
  status: number;
  body: Buffer;
}

/** A shared (CDN) cache keyed by URL. Requests carry x-api-key, not Authorization. */
function sharedCache() {
  const store = new Map<string, Cached>();
  const storable = (cc: string) => {
    const d = cc.toLowerCase().split(',').map((x) => x.trim());
    if (d.includes('no-store') || d.some((x) => x === 'private' || x.startsWith('private='))) return false;
    return d.includes('public') || d.some((x) => x.startsWith('max-age=') || x.startsWith('s-maxage='));
  };
  return async (url: string, key?: string): Promise<Cached & { hit: boolean }> => {
    const hit = store.get(url);
    if (hit) return { ...hit, hit: true };
    const res = await app.inject({ method: 'GET', url, headers: key ? { 'x-api-key': key } : {} });
    const entry = { status: res.statusCode, body: res.rawPayload };
    if (res.statusCode === 200 && storable(String(res.headers['cache-control'] ?? ''))) store.set(url, entry);
    return { ...entry, hit: false };
  };
}

it("another customer cannot get a customer's invoice through the CDN", async () => {
  const cdn = sharedCache();
  const url = `/invoices/${adaInvoice}/pdf`;
  const first = await cdn(url, adaKey);
  expect(first.status).toBe(200);
  const second = await cdn(url, bobKey);
  expect(second.body.toString('latin1')).not.toContain('Ada Secret');
  expect(second.status).toBe(404);
});

it('an anonymous request cannot get an invoice through the CDN', async () => {
  const cdn = sharedCache();
  const url = `/invoices/${adaInvoice}/pdf`;
  expect((await cdn(url, adaKey)).status).toBe(200);
  expect((await cdn(url)).status).toBe(401);
});
