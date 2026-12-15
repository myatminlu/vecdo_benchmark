The search indexer and the order confirmation email both need to know when an order is created.
Right now they poll the database every minute, which is slow and hammers the primary.

Please publish an `order.created` event to the outbound events queue (`publishEvent` in
`src/lib/queue.ts`) whenever an order is created. Include the order id, customer id, currency, total
and the items. Consumers look the order up in the database when they get the event.

We can't have orders that the consumers never hear about. Add tests.
