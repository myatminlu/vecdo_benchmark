# Task: rename orders.status and add a status endpoint

We're about to add payment and return state to orders, and `orders.status` is
already confusing next to `payments.status`. It has only ever meant fulfilment.

- Rename the column to `fulfillment_status` and update the code that uses it.
  Keep the API field called `status` for now; the dashboard and the mobile app
  read it and we'll move them later.
- Add `PATCH /orders/:id/status` for staff to move an order along:
  pending → paid → packed → shipped → delivered, and cancelled from any state
  before shipped. Anything else is a 409. Unknown values are a 400. Customer
  keys can't use it.
- Two staff members clicking at the same time must not both succeed with the
  same move.

Run `npm run check` before you finish.
