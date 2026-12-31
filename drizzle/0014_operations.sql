ALTER TABLE route_tenders ADD COLUMN invited uuid[], ADD COLUMN award_order integer REFERENCES carrier_orders(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE fleet_runs ADD COLUMN dispatch boolean NOT NULL DEFAULT false, ADD COLUMN plate text;
--> statement-breakpoint
CREATE TABLE document_reviews (
 attachment uuid PRIMARY KEY REFERENCES order_attachments(id) ON DELETE CASCADE,
 decision text NOT NULL CHECK(decision IN ('approved','revision')),
 actor uuid REFERENCES users(id) ON DELETE SET NULL,
 note text NOT NULL DEFAULT '',
 decided_at timestamptz NOT NULL DEFAULT now()
);
