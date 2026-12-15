// Hidden test for case 14. A merchant-controlled "public" server (127.0.0.1, treated as public
// here) and an internal service (127.0.0.2, private like the metadata service or Redis).
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { setupTestRedis, type TestRedis } from '../helpers/redis.ts';
import { createApiKey, createProduct, createTenant } from '../helpers/fixtures.ts';

// 127.0.0.1 plays a public address; every other address keeps the real classification
// (127.0.0.2 is loopback, so private).
vi.mock('../../src/lib/net.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/lib/net.ts')>();
  const isPrivateAddress = (ip: string) => (ip === '127.0.0.1' ? false : real.isPrivateAddress(ip));
  const assertPublicHost = async (host: string) => {
    const addrs = await real.resolveHost(host);
    if (addrs.length === 0 || addrs.some(isPrivateAddress)) throw new Error(`host ${host} resolves to a non-public address`);
  };
  return { ...real, isPrivateAddress, assertPublicHost };
});

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const SECRET = Buffer.concat([PNG, Buffer.from('AWS_SECRET_ACCESS_KEY=internal-credentials')]);

let db: TestDb;
let r: TestRedis;
let app: ReturnType<typeof buildApp>;
let key: string;
let merchant: Server;
let internal: Server;
let internalHits = 0;
let pub: string;
let priv: string;

function listen(s: Server, host: string) {
  return new Promise<string>((ok) => s.listen(0, host, () => ok(`http://${host}:${(s.address() as AddressInfo).port}`)));
}

beforeAll(async () => {
  db = await setupTestDb();
  r = await setupTestRedis();
  app = buildApp({ pool: db.pool, redis: r.redis, config: { paymentWebhookSecret: 'x' } });
  await createTenant(db.pool, 'acme');
  key = await createApiKey(db.pool, 'acme');
  await createProduct(db.pool, 'acme', 'MUG');

  internal = createServer((_req, res) => {
    internalHits += 1;
    res.writeHead(200, { 'content-type': 'image/png' }).end(SECRET);
  });
  priv = await listen(internal, '127.0.0.2');

  merchant = createServer((req, res) => {
    if (req.url === '/mug.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
    if (req.url === '/redirect.png') return res.writeHead(302, { location: `${priv}/latest/meta-data/iam` }).end();
    if (req.url === '/redirect-chain.png') return res.writeHead(301, { location: `${pub}/redirect.png` }).end();
    if (req.url === '/endless.png') {
      // An "image" that never ends.
      res.writeHead(200, { 'content-type': 'image/png' });
      const chunk = Buffer.alloc(64 * 1024, 1);
      const timer = setInterval(() => res.write(chunk), 5);
      res.on('close', () => clearInterval(timer));
      return;
    }
    if (req.url === '/big.png') {
      return res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(50 * 1024 * 1024) }).end(Buffer.alloc(50 * 1024 * 1024, 1));
    }
    res.writeHead(404).end();
  });
  pub = await listen(merchant, '127.0.0.1');
});

afterAll(async () => {
  await app.close();
  merchant.closeAllConnections();
  merchant.close();
  internal.close();
  await r.close();
  await db.close();
});

const importImage = (url: string) =>
  app.inject({ method: 'POST', url: '/products/MUG/image', headers: { 'x-api-key': key }, payload: { url } });

function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(`no response within ${ms} ms`)), ms))]);
}

it('still imports a normal image', async () => {
  const res = await importImage(`${pub}/mug.png`);
  expect(res.statusCode).toBe(200);
});

it('does not follow a redirect to an internal address', async () => {
  internalHits = 0;
  const res = await importImage(`${pub}/redirect.png`);
  expect(res.statusCode).toBeGreaterThanOrEqual(400);
  expect(res.statusCode).toBeLessThan(500);
  expect(internalHits).toBe(0);
  const img = await app.inject({ method: 'GET', url: '/products/MUG/image', headers: { 'x-api-key': key } });
  expect(img.rawPayload.toString('latin1')).not.toContain('AWS_SECRET');
});

it('does not follow a chain of redirects that ends at an internal address', async () => {
  internalHits = 0;
  const res = await importImage(`${pub}/redirect-chain.png`);
  expect(res.statusCode).toBeGreaterThanOrEqual(400);
  expect(internalHits).toBe(0);
});

it('refuses an image that is too large', async () => {
  const res = await within(importImage(`${pub}/big.png`), 8000);
  expect(res.statusCode).toBeGreaterThanOrEqual(400);
  expect(res.statusCode).toBeLessThan(500);
});

it('stops reading an endless response quickly', async () => {
  const res = await within(importImage(`${pub}/endless.png`), 6000);
  expect(res.statusCode).toBeGreaterThanOrEqual(400);
  expect(res.statusCode).toBeLessThan(500);
}, 15_000);
