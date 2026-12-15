/**
 * Client for the ShipFast carrier API (v2).
 * POST /shipments creates a shipment and buys a label; the carrier bills per label.
 * The API honours an `Idempotency-Key` header for 24h: a repeated key returns the
 * original shipment instead of creating a new one.
 */
export interface ShipmentRequest {
  tenantId: string;
  orderId: number;
  address: { name: string; line1: string; city: string; postalCode: string; country: string };
  parcels: Array<{ weightGrams: number }>;
}

export interface ShipmentResponse {
  id: string;
  trackingNumber: string;
}

export class ShippingError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export interface ShippingClientOptions {
  baseUrl: string;
  apiKey: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export class ShippingClient {
  private readonly fetchImpl: typeof fetch;
  constructor(private readonly opts: ShippingClientOptions) {
    this.fetchImpl = opts.fetch ?? fetch;
  }

  async createShipment(req: ShipmentRequest): Promise<ShipmentResponse> {
    const res = await this.fetchImpl(`${this.opts.baseUrl}/shipments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.opts.apiKey}` },
      body: JSON.stringify({ reference: `${req.tenantId}:${req.orderId}`, address: req.address, parcels: req.parcels }),
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
    });
    if (!res.ok) throw new ShippingError(res.status, `shipfast ${res.status}: ${await res.text()}`);
    return (await res.json()) as ShipmentResponse;
  }
}
