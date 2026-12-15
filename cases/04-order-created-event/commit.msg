Publish order.created when an order is created

The event carries the order id, customer, currency, total and items. It is
published inside the order transaction so a failed publish rolls the order
back and consumers never miss an order.
