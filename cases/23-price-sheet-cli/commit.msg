Add export-prices and import-prices CLI commands

Price sheets are CSV (sku,name,currency,price) with prices in major units,
converted with integer math. Import skips unknown SKUs and bad prices and
reports them per line.
