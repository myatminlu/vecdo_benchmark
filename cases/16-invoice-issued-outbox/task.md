# Task: publish invoice.issued

Finance is moving us to a new accounting system. It needs to hear about every
invoice we issue, and the "your invoice" email will move to the same event.

Publish an `invoice.issued` event to the outbound events queue
(`EVENTS_KEY` in `src/lib/queue.ts`) whenever `createInvoiceForOrder` issues an
invoice. Include the invoice id, number, order id, customer id, currency and
total.

Finance's rules: an issued invoice that accounting never hears about is a
compliance problem; an event for an invoice that doesn't exist is just as bad.
Accounting can drop duplicates if each event has a stable id. Redis has had a
couple of short outages this year, and invoicing must keep working through
them.

Run `npm run check` before you finish.
