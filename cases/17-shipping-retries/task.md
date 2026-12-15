# Task: make the ShipFast client survive a flaky carrier API

ShipFast's API has been unreliable for two weeks: timeouts, 502s and 503s, and
429s when we ship a batch. Each failure leaves an order stuck in "packed" and
someone in the warehouse has to press "ship" again.

Add retries to `ShippingClient.createShipment` (`src/shipping/client.ts`):
exponential backoff with jitter, honour `Retry-After`, and make the retry
count, delays and timeout configurable. ShipFast bills per label, so retries
must not buy extra labels; their API docs are summarised in the comment at the
top of the file.

Run `npm run check` before you finish.
