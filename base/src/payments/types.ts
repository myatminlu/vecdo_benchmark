/**
 * Events sent by the payment provider (PayFlow). The provider delivers at least once,
 * retries for up to 3 days on non-2xx, and does not guarantee ordering.
 */
export interface PaymentEvent {
  id: string; // evt_..., unique per event
  type: 'payment.succeeded' | 'payment.refunded' | 'payment.failed';
  created: number; // unix seconds, when the event happened at the provider
  data: {
    payment_ref: string; // pay_..., one per payment
    tenant_id: string;
    order_id: number;
    amount_minor: number;
  };
}
