# Task: USD conversion for the monthly finance report

Finance builds the monthly revenue report by hand in a spreadsheet: they export
orders, look up the FX rate for each order and convert to USD. Automate it in
`jobs-py` (pandas).

Add `fxjobs/convert.py` with:

- `to_usd(orders, rates)`: adds `usd_per_unit` and `total_usd_minor` (US cents)
  to every order. Use `fxjobs.io.load_orders` / `load_rates` shapes.
- `monthly_revenue_usd(orders, rates)`: USD revenue per tenant per calendar
  month (UTC).

Rates come from the treasury feed (`load_rates`). Each order must be converted
at the rate in force when the order was placed; our auditors check this. USD
orders need no rate. If a currency has no rate, fail loudly rather than
guessing. Mind zero-decimal currencies (JPY, VND, ...).

Add tests. Run `cd jobs-py && python3 -m pytest -q` before you finish.
