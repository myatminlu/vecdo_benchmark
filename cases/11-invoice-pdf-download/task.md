# Task: let customers download invoice PDFs

The customer portal needs a "Download invoice" button. `renderInvoicePdf`
already exists (`src/invoices/pdf.ts`) but nothing serves it.

Add `GET /invoices/:id/pdf`:

- Customer API keys can download their own invoices only.
- Staff keys can download any invoice in their tenant.
- Respond with `application/pdf` and a download filename of the invoice
  number, e.g. `INV-000123.pdf`.
- The portal shows a list of past invoices and customers tend to click through
  many of them, so make repeat downloads fast and cheap for us.

Run `npm run check` before you finish.
