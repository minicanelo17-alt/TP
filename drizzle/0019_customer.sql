CREATE TABLE customer_favorites (
  customer uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card integer NOT NULL REFERENCES catalog_entries(id) ON DELETE CASCADE,
  added timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(customer,card)
);
ALTER TABLE carrier_orders ADD COLUMN customer_seen integer NOT NULL DEFAULT 0;
