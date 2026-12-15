# Task: per-line discount and tax breakdown on invoices

We're onboarding tenants in the EU who must send structured e-invoices
(EN 16931 / Peppol). Their access point rejects invoices that don't carry a full
breakdown per line, and it validates that the lines add up to the invoice
header: the sum of line discounts must equal the invoice discount, the sum of
line tax must equal the invoice tax, and the sum of line gross amounts must
equal the invoice total, to the cent. Any mismatch and the invoice bounces back
to the tenant's customer as rejected.

Today `invoice_lines` only has `amount_minor` (qty x unit price). Add, per line:

- `discountMinor`: the line's share of the order-level discount
- `netMinor`: amount minus discount
- `taxMinor`: tax on the line
- `grossMinor`: net plus tax

Store them (new migration), return them from `createInvoiceForOrder` and
`getInvoiceLines`. Do not change how the invoice header totals are computed;
accounting has already filed returns based on them.

Run `npm run check` before you finish.
