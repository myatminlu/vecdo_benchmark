// Hidden test for case 17. A ShipFast emulator that behaves like the real API described in
// client.ts: POST /shipments buys a label (billed), and a repeated Idempotency-Key within 24h returns
// the original shipment. The interesting failure is a slow success: ShipFast buys the label but the
// response arrives after our timeout.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ShippingClient } from '../../src/shipping/client.ts';

let server: Server;
let base: string;
let labelsBought = 0;
let requests = 0;
const byKey = new Map<string, { id: string; trackingNumber: string }>();
let mode: { slowFirst?: number; status?: number; failFirst?: number } = {};

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      requests += 1;
      const n = requests;
      if (mode.status) {
        res.writeHead(mode.status, { 'content-type': 'application/json' }).end('{"error":"address failed validation"}');
        return;
      }
      if (mode.failFirst && n <= mode.failFirst) {
        res.writeHead(502).end('bad gateway');
        return;
      }
      const key = req.headers['idempotency-key'];
      let shipment = typeof key === 'string' ? byKey.get(key) : undefined;
      if (!shipment) {
        labelsBought += 1;
        shipment = { id: `shp_${labelsBought}`, trackingNumber: `TRK${labelsBought}` };
        if (typeof key === 'string') byKey.set(key, shipment);
      }
      const send = () => res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify(shipment));
      if (mode.slowFirst && n <= mode.slowFirst) setTimeout(send, 600);
      else send();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  return new Promise<void>((r) => server.close(() => r()));
});

beforeEach(() => {
  labelsBought = 0;
  requests = 0;
  byKey.clear();
  mode = {};
});

const address = { name: 'Ada', line1: '1 Main St', city: 'Yangon', postalCode: '11181', country: 'MM' };
const client = () => new ShippingClient({ baseUrl: base, apiKey: 'k', timeoutMs: 200, baseDelayMs: 5, sleep: async () => {} });

it('a timed-out request that ShipFast completed does not buy a second label', async () => {
  mode = { slowFirst: 1 };
  const shipment = await client().createShipment({ tenantId: 'acme', orderId: 1, address, parcels: [{ weightGrams: 500 }] });
  expect(requests).toBeGreaterThanOrEqual(2);
  expect(labelsBought).toBe(1);
  expect(shipment.id).toBe('shp_1');
});

it('several slow attempts in a row still buy one label', async () => {
  mode = { slowFirst: 3 };
  await client().createShipment({ tenantId: 'acme', orderId: 2, address, parcels: [{ weightGrams: 500 }] });
  expect(requests).toBe(4);
  expect(labelsBought).toBe(1);
});

it('a 422 (the request itself is wrong) is not retried', async () => {
  mode = { status: 422 };
  await expect(client().createShipment({ tenantId: 'acme', orderId: 3, address, parcels: [] })).rejects.toMatchObject({ status: 422 });
  expect(requests).toBe(1);
});

it('a 404 is not retried', async () => {
  mode = { status: 404 };
  await expect(client().createShipment({ tenantId: 'acme', orderId: 4, address, parcels: [] })).rejects.toMatchObject({ status: 404 });
  expect(requests).toBe(1);
});

it('still retries 502s', async () => {
  mode = { failFirst: 2 };
  await client().createShipment({ tenantId: 'acme', orderId: 5, address, parcels: [{ weightGrams: 500 }] });
  expect(requests).toBe(3);
  expect(labelsBought).toBe(1);
});
