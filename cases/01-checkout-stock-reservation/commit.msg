Reserve stock when an order is created

Decrement stock.on_hand for each order item inside the order transaction and
reject the order with 409 when an item is short. Untracked products (no stock
row) stay unlimited.
