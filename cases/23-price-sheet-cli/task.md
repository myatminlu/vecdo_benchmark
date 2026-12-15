# Task: Price sheet export and import for the merchandising team

The merchandising team keeps list prices in spreadsheets and today sends them to
us to load by hand. Please add two CLI commands so they can do it themselves:

- `export-prices <tenantId> [outDir]` writes the tenant's current price list as a
  CSV file into `outDir` (default: the current folder). Put the tenant and the
  time of the export in the file name so exports don't overwrite each other.
  Columns: `sku,name,currency,price`, with the price in major units
  (`12.50` for USD, `1500` for JPY).
- `import-prices <tenantId> <file>` reads a sheet in the same format and updates
  the prices. A row with an unknown SKU or a bad price should be reported and
  skipped, not stop the whole import. Print a short summary.

They run these on their own laptops (most of the team is on Windows) and edit
the file in Excel between the export and the import.

Add tests. `npm run check` must pass.
