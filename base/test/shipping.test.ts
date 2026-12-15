import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ShippingClient, ShippingError } from '../src/shipping/client.ts';

let server: Server;
let base: string;
const seen: Array<{ headers: Record<string, unknown>; body: unknown }> = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      seen.push({ headers: req.headers, body });
      if (body.address?.country === 'XX') {
        res.writeHead(422, { 'content-type': 'application/json' }).end('{"error":"unsupported country"}');
        return;
      }
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ id: `shp_${seen.length}`, trackingNumber: `TRK${seen.length}` }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((r) => server.close(() => r())));

const address = { name: 'Ada', line1: '1 Main St', city: 'Yangon', postalCode: '11181', country: 'MM' };

it('creates a shipment', async () => {
  const client = new ShippingClient({ baseUrl: base, apiKey: 'k' });
  const res = await client.createShipment({ tenantId: 'acme', orderId: 7, address, parcels: [{ weightGrams: 500 }] });
  expect(res.id).toMatch(/^shp_/);
  expect(seen.at(-1)!.headers.authorization).toBe('Bearer k');
  expect(seen.at(-1)!.body).toMatchObject({ reference: 'acme:7' });
});

it('surfaces carrier errors', async () => {
  const client = new ShippingClient({ baseUrl: base, apiKey: 'k' });
  await expect(client.createShipment({ tenantId: 'acme', orderId: 8, address: { ...address, country: 'XX' }, parcels: [] })).rejects.toBeInstanceOf(ShippingError);
});
