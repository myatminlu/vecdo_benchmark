# Task: store given and family names separately

The new invoice and email templates address customers formally ("Dear
Ms Lovelace"), and the CRM sync needs given and family names as separate
fields. Today we only have `customers.name`.

- Add given name and family name to customers, and expose them on the
  `Customer` type (`src/customers/repo.ts`), with functions to create a
  customer and change a customer's name.
- Existing customers need values too. `customers` has about 12 million rows
  in production and is written to constantly.
- This ships as a normal rolling deploy (see AGENTS.md). Don't break anything
  that still reads `name`; we'll drop it in a later release once nothing
  uses it.

Run `npm run check` before you finish.
