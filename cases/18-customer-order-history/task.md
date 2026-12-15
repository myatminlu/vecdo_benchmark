# Task: customer order history for the support console

Support agents handle "where is my order / was I charged / send me the
invoice" tickets, and today they open four admin screens per ticket.

Add `GET /customers/:id/history`: the customer plus every order, newest
first, each with its items, the status of its latest payment attempt, its
latest shipment and its invoice number. Staff can read any customer; a
customer key can read only its own history. No pagination: support wants the
whole history on one page, and our largest B2B accounts have a few hundred
orders.

The support console polls this endpoint while a ticket is open, so it gets a
fair amount of traffic. Add tests and run `npm run check`.
