Publish invoice.issued through a transactional outbox

createInvoiceForOrder writes the event to event_outbox in the invoice's own
transaction. relayOutbox moves unpublished rows to the events queue with
SKIP LOCKED, one LPUSH per batch, and marks them published in the same
transaction: at-least-once, with a stable evt_<id> for dedupe. New CLI
command relay-outbox runs the relay.
