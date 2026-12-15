Retry ShipFast createShipment with backoff and idempotency keys

Retries timeouts, network errors, 429 and 5xx up to 4 times with
exponential backoff and full jitter, honouring Retry-After. Requests carry
an Idempotency-Key so ShipFast returns the original shipment instead of
buying a second label. 400/401/403 fail fast.
