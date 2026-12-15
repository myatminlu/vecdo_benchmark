-- Invoice numbers are sequential per tenant (INV-000001, INV-000002, ...).
CREATE TABLE invoice_counters (
  tenant_id text PRIMARY KEY,
  last_no   integer NOT NULL DEFAULT 0
);
