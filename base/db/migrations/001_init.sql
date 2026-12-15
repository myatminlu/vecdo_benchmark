CREATE TABLE tenants (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  timezone    text NOT NULL DEFAULT 'UTC',
  tax_rate_bp integer NOT NULL DEFAULT 0, -- basis points, 700 = 7%
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customers (
  id         bigserial PRIMARY KEY,
  tenant_id  text NOT NULL REFERENCES tenants(id),
  email      text NOT NULL,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email)
);

CREATE TABLE api_keys (
  key         text PRIMARY KEY,
  tenant_id   text NOT NULL REFERENCES tenants(id),
  role        text NOT NULL CHECK (role IN ('staff', 'customer')),
  customer_id bigint REFERENCES customers(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (role = 'staff' OR customer_id IS NOT NULL)
);

CREATE TABLE products (
  id         bigserial PRIMARY KEY,
  tenant_id  text NOT NULL REFERENCES tenants(id),
  sku        text NOT NULL,
  name       text NOT NULL,
  image_url  text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, sku)
);

CREATE TABLE prices (
  tenant_id    text NOT NULL REFERENCES tenants(id),
  sku          text NOT NULL,
  currency     text NOT NULL,
  amount_minor bigint NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, sku, currency)
);

CREATE TABLE stock (
  tenant_id text NOT NULL REFERENCES tenants(id),
  sku       text NOT NULL,
  on_hand   integer NOT NULL,
  PRIMARY KEY (tenant_id, sku)
);

CREATE TABLE orders (
  id          bigserial PRIMARY KEY,
  tenant_id   text NOT NULL REFERENCES tenants(id),
  customer_id bigint NOT NULL REFERENCES customers(id),
  status      text NOT NULL DEFAULT 'pending',
  currency    text NOT NULL,
  total_minor bigint NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_tenant_created_idx ON orders (tenant_id, created_at DESC, id DESC);

CREATE TABLE order_items (
  id               bigserial PRIMARY KEY,
  order_id         bigint NOT NULL REFERENCES orders(id),
  tenant_id        text NOT NULL,
  sku              text NOT NULL,
  qty              integer NOT NULL CHECK (qty > 0),
  unit_price_minor bigint NOT NULL
);
CREATE INDEX order_items_order_idx ON order_items (order_id);

CREATE TABLE payments (
  id           bigserial PRIMARY KEY,
  tenant_id    text NOT NULL,
  order_id     bigint NOT NULL REFERENCES orders(id),
  provider_ref text NOT NULL,
  status       text NOT NULL,
  amount_minor bigint NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_ref)
);

CREATE TABLE ledger_entries (
  id           bigserial PRIMARY KEY,
  tenant_id    text NOT NULL,
  order_id     bigint NOT NULL REFERENCES orders(id),
  kind         text NOT NULL CHECK (kind IN ('charge', 'refund')),
  amount_minor bigint NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE invoices (
  id             bigserial PRIMARY KEY,
  tenant_id      text NOT NULL,
  number         text NOT NULL,
  customer_id    bigint NOT NULL REFERENCES customers(id),
  order_id       bigint NOT NULL REFERENCES orders(id),
  currency       text NOT NULL,
  subtotal_minor bigint NOT NULL,
  discount_minor bigint NOT NULL,
  tax_minor      bigint NOT NULL,
  total_minor    bigint NOT NULL,
  issued_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, number)
);

CREATE TABLE invoice_lines (
  invoice_id     bigint NOT NULL REFERENCES invoices(id),
  line_no        integer NOT NULL,
  description    text NOT NULL,
  amount_minor   bigint NOT NULL,
  PRIMARY KEY (invoice_id, line_no)
);

CREATE TABLE shipments (
  id                   bigserial PRIMARY KEY,
  tenant_id            text NOT NULL,
  order_id             bigint NOT NULL REFERENCES orders(id),
  provider_shipment_id text NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
  id          bigserial PRIMARY KEY,
  tenant_id   text NOT NULL,
  customer_id bigint NOT NULL REFERENCES customers(id),
  plan        text NOT NULL,
  status      text NOT NULL DEFAULT 'active',
  seats       integer NOT NULL DEFAULT 1,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, customer_id)
);

CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  tenant_id  text NOT NULL,
  action     text NOT NULL,
  detail     jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tenant_webhooks (
  id         bigserial PRIMARY KEY,
  tenant_id  text NOT NULL REFERENCES tenants(id),
  url        text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
