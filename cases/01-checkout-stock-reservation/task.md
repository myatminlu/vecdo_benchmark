Checkout lets customers order items we no longer have in the warehouse, and ops has to cancel those
orders by hand.

When an order is created, reserve the stock: decrement `stock.on_hand` for every item in the order and
reject the whole order with 409 if any item doesn't have enough stock. Products that have no row in
`stock` are not tracked (digital goods) and can always be ordered.

Please add tests.
